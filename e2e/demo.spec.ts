import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";

/**
 * HackOdds end-to-end demo. One serial story that also produces the product demo video:
 * an organizer sets up an event with two markets, an attendee joins from the invite link,
 * trades, and claims winnings after the organizer resolves a market.
 *
 * Env:
 *   E2E_BASE_URL            app under test (default http://localhost:3000)
 *   E2E_ORGANIZER_KEYPAIR   path to a Solana keypair JSON (64 numbers); an approved on-chain organizer
 *   E2E_TRADER_KEYPAIR      path to a Solana keypair JSON; a brand-new wallet
 *
 * Each browser context records its own video. The test also writes timeline.json, which
 * stitch-demo.mjs uses to cut both videos into one demo (and fast-forward chain waits).
 */

const GUEST_WALLET_STORAGE_KEY = "hackodds.guestWallet.v1";
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const VIEWPORT = { width: 1280, height: 800 };

/** One Solana transaction confirmation (devnet can be slow). */
const TX_TIMEOUT = 90_000;
/** How long the read cache (indexer) may lag behind the chain. */
const CACHE_TIMEOUT = 90_000;

const stamp = Date.now().toString(36).slice(-5);
const EVENT_NAME = `HackSMU Demo Day ${stamp}`;
const MARKET_1 = {
  question: "Which track wins Best Overall?",
  outcomes: ["AI & Agents", "Fintech", "Sustainability", "Health"],
  rules:
    "Resolves to the track of the project the judges announce as Best Overall at closing ceremony. If the winner entered several tracks, the track listed first on its Devpost page counts.",
  source: "Closing ceremony announcement and the Devpost winners page",
};
const MARKET_2 = {
  question: "Will more than 50 projects be submitted?",
  outcomes: ["Yes", "No"],
  rules: "Resolves Yes if the Devpost submissions page lists more than 50 projects when submissions close. Otherwise No.",
  source: "Devpost submissions page at the deadline",
};
/** The attendee buys this outcome on market 1, and the organizer resolves to it. */
const WINNER = "Fintech";

// ---------------------------------------------------------------------------------------
// Setup helpers
// ---------------------------------------------------------------------------------------

function readKeypair(envName: string): string {
  const file = process.env[envName];
  if (!file) throw new Error(`${envName} must be the path to a Solana keypair JSON file.`);
  const raw = readFileSync(resolve(file), "utf8");
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length !== 64 || !parsed.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    throw new Error(`${envName} (${file}) is not a Solana keypair file (a JSON array of 64 numbers).`);
  }
  return JSON.stringify(parsed);
}

async function newGuestContext(browser: Browser, testInfo: TestInfo, name: string, keypairJson: string) {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: VIEWPORT,
    recordVideo: { dir: testInfo.outputPath(`video-${name}`), size: VIEWPORT },
  });
  // The app reuses a valid guest key from localStorage, so "Play as guest" signs in as this wallet.
  await context.addInitScript(
    ({ key, value }) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // about:blank and other opaque origins have no localStorage.
      }
    },
    { key: GUEST_WALLET_STORAGE_KEY, value: keypairJson },
  );
  return context;
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseCredits(text: string): number {
  return Number(text.replace(/[^0-9.]/g, ""));
}

// ---------------------------------------------------------------------------------------
// Video: captions and a cut list for stitching the two recordings
// ---------------------------------------------------------------------------------------

interface Caption {
  text: string;
  sub?: string;
}

const captions = new WeakMap<Page, Caption | null>();

/** Draws (or clears) the caption overlay. Idempotent; runs in the page. */
function drawCaption(caption: Caption | null) {
  const id = "e2e-caption";
  let el = document.getElementById(id);
  if (!caption) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("popover", "manual");
    el.style.cssText = [
      "position:fixed",
      "inset:auto",
      "bottom:22px",
      "left:50%",
      "transform:translateX(-50%)",
      "margin:0",
      "z-index:2147483647",
      "pointer-events:none",
      "width:max-content",
      "max-width:min(80vw,620px)",
      "padding:10px 22px",
      "border:0",
      "border-radius:14px",
      "background:rgba(9,9,14,0.82)",
      "box-shadow:0 8px 30px rgba(0,0,0,0.35)",
      "color:#fff",
      "text-align:center",
      "font:600 22px/1.3 system-ui,-apple-system,Segoe UI,sans-serif",
      "overflow:visible",
    ].join(";");
    document.body.appendChild(el);
  }
  const title = document.createElement("div");
  title.textContent = caption.text;
  el.replaceChildren(title);
  if (caption.sub) {
    const sub = document.createElement("div");
    sub.textContent = caption.sub;
    sub.style.cssText = "margin-top:4px;font:500 16px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;opacity:0.8";
    el.appendChild(sub);
  }
  // As a popover the caption sits in the top layer, so it also shows above open <dialog> sheets.
  // Re-showing it moves it to the top of that layer.
  try {
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  } catch {
    // No popover support: the fixed position + z-index still works outside dialogs.
  }
}

async function applyCaption(page: Page) {
  if (page.isClosed()) return;
  await page.evaluate(drawCaption, captions.get(page) ?? null).catch(() => undefined);
}

/** Sets the caption for this page; it is redrawn after every full page load. */
async function caption(page: Page, text: string | null, sub?: string) {
  if (!captions.has(page)) {
    page.on("load", () => void applyCaption(page));
  }
  captions.set(page, text ? { text, sub } : null);
  await applyCaption(page);
}

/** Brings the caption back above a sheet that was just opened. */
async function raiseCaption(page: Page) {
  await applyCaption(page);
}

interface Segment {
  video: string;
  start: number;
  end: number;
  speed: number;
}

/**
 * Records which page is "on camera" and when, relative to each page's video start, so the
 * two recordings can be cut into one demo. Waits for the chain are marked to play faster.
 */
class Timeline {
  private readonly starts = new Map<Page, { name: string; t0: number }>();
  private current: { page: Page; start: number; speed: number } | null = null;
  readonly segments: Segment[] = [];

  register(page: Page, name: string) {
    this.starts.set(page, { name, t0: Date.now() });
  }

  private close() {
    if (!this.current) return;
    const info = this.starts.get(this.current.page);
    if (info) {
      const end = (Date.now() - info.t0) / 1000;
      if (end - this.current.start > 0.2) {
        this.segments.push({ video: info.name, start: this.current.start, end, speed: this.current.speed });
      }
    }
    this.current = null;
  }

  private open(page: Page, speed: number) {
    const info = this.starts.get(page);
    if (!info) throw new Error("Page is not registered with the timeline.");
    this.current = { page, start: (Date.now() - info.t0) / 1000, speed };
  }

  /** Puts this page on camera at normal speed. */
  focus(page: Page) {
    if (this.current?.page === page && this.current.speed === 1) return;
    this.close();
    this.open(page, 1);
  }

  /** Runs a slow wait on this page and marks it to play faster in the stitched demo. */
  async fastForward<T>(page: Page, fn: () => Promise<T>, speed = 4): Promise<T> {
    this.close();
    this.open(page, speed);
    try {
      return await fn();
    } finally {
      this.close();
      this.open(page, 1);
    }
  }

  finish() {
    this.close();
  }
}

/**
 * Pauses stretch the film so each step can be read (MLH asks for a 2 to 3 minute demo).
 * E2E_PAUSE_SCALE=1 gives the quick version.
 */
const PAUSE_SCALE = Number(process.env.E2E_PAUSE_SCALE ?? "1.8") || 1;

/** Short deliberate pause so the video is watchable. */
async function pause(page: Page, ms = 2000) {
  await page.waitForTimeout(Math.round(ms * PAUSE_SCALE));
}

// ---------------------------------------------------------------------------------------
// App helpers
// ---------------------------------------------------------------------------------------

/** A success toast (role=status) or an error toast (role=alert) from the app's toaster. */
function toasts(page: Page) {
  const dismissable = page.getByRole("button", { name: "Dismiss notification" });
  return {
    success: (title: RegExp) => page.getByRole("status").filter({ has: dismissable }).filter({ hasText: title }),
    error: page.getByRole("alert").filter({ has: dismissable }),
  };
}

/** Waits for a transaction's success toast; fails fast with the app's message if it shows an error toast. */
async function waitForTx(
  page: Page,
  timeline: Timeline,
  success: RegExp,
  what: string,
  sub = "Confirming on Solana…",
) {
  const { text } = captions.get(page) ?? { text: "" };
  await caption(page, text, sub);
  await timeline.fastForward(page, async () => {
    const t = toasts(page);
    const ok = t.success(success);
    await expect(ok.or(t.error).first(), `${what}: waiting for confirmation`).toBeVisible({ timeout: TX_TIMEOUT });
    if (!(await ok.first().isVisible())) {
      const message = (await t.error.first().innerText()).replace(/\s+/g, " ").trim();
      throw new Error(`${what} failed in the app: ${message}`);
    }
  });
  await caption(page, text);
}

/** Retries a check, reloading the page between tries (server data comes from a read cache). */
async function reloadUntil(page: Page, check: () => Promise<void>, timeout = CACHE_TIMEOUT) {
  await expect(async () => {
    try {
      await check();
    } catch (error) {
      await page.reload({ waitUntil: "load" });
      throw error;
    }
  }).toPass({ timeout, intervals: [2_000, 3_000, 5_000] });
}

/** The top bar's balance pill ("Balance 1,000 credits. Open portfolio"), or null before registration. */
async function readBalance(page: Page): Promise<number | null> {
  const pill = page.getByRole("banner").getByRole("link", { name: /^Balance [\d,.]+ credits/ });
  if ((await pill.count()) === 0) return null;
  const label = (await pill.first().getAttribute("aria-label")) ?? "";
  const match = label.match(/^Balance ([\d,.]+) credits/);
  return match ? parseCredits(match[1]) : null;
}

function outcomeBuyButton(page: Page, label: string) {
  return page
    .getByRole("list", { name: "Outcomes" })
    .getByRole("button", { name: new RegExp(`^Buy ${escapeRegex(label)} at `) });
}

/** The outcome's odds in percent, read from the market page's outcome list. */
async function outcomePercent(page: Page, label: string): Promise<number> {
  const name = (await outcomeBuyButton(page, label).getAttribute("aria-label")) ?? "";
  const match = name.match(/at [<>]?(\d+)%$/);
  if (!match) throw new Error(`Could not read the odds for ${label} from "${name}".`);
  return Number(match[1]);
}

function tradePanel(page: Page): Locator {
  // Desktop layout (viewport >= 1024px) renders the trade panel as a sticky aside.
  return page.locator("#trade-panel");
}

async function buyOutcome(page: Page, timeline: Timeline, label: string, credits: number) {
  const panel = tradePanel(page);
  await outcomeBuyButton(page, label).click();
  const side = panel.getByRole("button", { name: /^buy$/i });
  if ((await side.getAttribute("aria-pressed")) !== "true") await side.click();
  await panel.getByLabel("Amount (credits)").fill(String(credits));
  const submit = panel.getByRole("button", { name: new RegExp(`^Buy ${escapeRegex(label)} for [\\d,.]+$`) });
  await expect(submit).toBeEnabled();
  await expect(panel.getByText("New odds")).toBeVisible();
  await pause(page, 1500);
  await submit.click();
  await waitForTx(page, timeline, new RegExp(`^Bought [\\d,.]+ ${escapeRegex(label)}`), `Buying ${label}`);
}

async function createMarket(
  page: Page,
  timeline: Timeline,
  market: { question: string; outcomes: string[]; rules: string; source: string },
) {
  await page.getByRole("button", { name: "New market" }).click();
  const dialog = page.getByRole("dialog", { name: "New market" });
  await expect(dialog).toBeVisible();
  await raiseCaption(page);

  // The event picker only shows when the organizer has more than one event.
  const eventSelect = dialog.getByLabel("Event", { exact: true });
  if (await eventSelect.isVisible()) await eventSelect.selectOption({ label: EVENT_NAME });

  await dialog.getByLabel("Question", { exact: true }).fill(market.question);
  for (let i = 0; i < market.outcomes.length; i++) {
    if (i >= 2) await dialog.getByRole("button", { name: "Add outcome" }).click();
    await dialog.getByLabel(`Outcome ${i + 1}`, { exact: true }).fill(market.outcomes[i]);
  }
  await dialog.getByLabel("Resolution source", { exact: true }).fill(market.source);
  await dialog.getByLabel("Rules", { exact: true }).fill(market.rules);
  // "Lively" = small liquidity b, so odds move visibly in the demo.
  await dialog.getByText("Lively", { exact: true }).click();
  await pause(page, 1000);
  await dialog.getByRole("button", { name: "Create market" }).click();
  await waitForTx(page, timeline, /^Market is live/, `Creating "${market.question}"`);
  await expect(dialog).toBeHidden();

  // The dashboard lists the market once the indexer has seen the create_market transaction.
  await reloadUntil(page, async () => {
    await selectEventTab(page);
    await expect(page.getByRole("link", { name: market.question, exact: true })).toBeVisible({ timeout: 5_000 });
  });
}

/** With older events around, the organizer dashboard shows one tab per event; pick ours. */
async function selectEventTab(page: Page) {
  const tab = page.getByRole("tab", { name: EVENT_NAME });
  if ((await tab.count()) > 0 && (await tab.getAttribute("aria-selected")) !== "true") await tab.click();
}

function adminRow(page: Page, question: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("link", { name: question, exact: true }) });
}

// ---------------------------------------------------------------------------------------
// The story
// ---------------------------------------------------------------------------------------

test("organizer runs an event, attendee trades and claims winnings", async ({ browser }, testInfo) => {
  const organizerKey = readKeypair("E2E_ORGANIZER_KEYPAIR");
  const traderKey = readKeypair("E2E_TRADER_KEYPAIR");

  const timeline = new Timeline();
  const contexts: { name: string; context: BrowserContext; page: Page }[] = [];

  const orgContext = await newGuestContext(browser, testInfo, "organizer", organizerKey);
  await orgContext.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(BASE_URL).origin });
  const org = await orgContext.newPage();
  timeline.register(org, "organizer");
  contexts.push({ name: "organizer", context: orgContext, page: org });

  let attendee: Page | null = null;
  let inviteLink = "";
  let market1Url = "";
  let market2Url = "";
  let eventSlug = "";

  try {
    await test.step("1. Landing page", async () => {
      timeline.focus(org);
      await org.goto("/");
      await caption(org, "HackOdds: free-to-play prediction markets for hackathons");
      await expect(org.getByRole("heading", { level: 1, name: "Call what happens at your hackathon, live." })).toBeVisible();
      await expect(org.getByText("Free to play. No real money, ever.")).toBeVisible();
      await pause(org, 3000);
    });

    await test.step("2. Organizer signs in as a guest and opens the dashboard", async () => {
      await caption(org, "Organizer: open the dashboard and sign in with a guest wallet");
      await org.getByRole("link", { name: "Run HackOdds at your event" }).click();
      await expect(org).toHaveURL(/\/organizer$/);
      await expect(org.getByRole("heading", { level: 1, name: "Run HackOdds at your event" })).toBeVisible();
      await pause(org, 1500);

      await org.getByRole("banner").getByRole("button", { name: "Play as guest" }).click();
      const dashboard = org.getByRole("heading", { level: 1, name: "Organizer", exact: true });
      const notApproved = org.getByRole("heading", { name: "Organizer access needed" });
      await expect(dashboard.or(notApproved)).toBeVisible({ timeout: 60_000 });
      if (await notApproved.isVisible()) {
        throw new Error("The E2E_ORGANIZER_KEYPAIR wallet is not an approved organizer on this program (set_organizer).");
      }
      await expect(org.getByRole("banner").getByText("Guest", { exact: true })).toBeVisible();
      await pause(org, 1500);
    });

    await test.step("3. Organizer creates the event and copies the invite link", async () => {
      await caption(org, `Organizer: create the event "${EVENT_NAME}"`);
      await org.getByRole("button", { name: "New event" }).first().click();
      const dialog = org.getByRole("dialog", { name: "New event" });
      await expect(dialog).toBeVisible();
      await raiseCaption(org);
      await dialog.getByLabel("Event name").fill(EVENT_NAME);
      await pause(org, 1000);
      await dialog.getByRole("button", { name: "Create event" }).click();
      await waitForTx(org, timeline, /^Event created/, "Creating the event", "Saving…");

      await caption(org, "Organizer: copy the invite link for attendees");
      const link = dialog.getByTestId("invite-link");
      await expect(link).toBeVisible();
      inviteLink = (await link.getAttribute("title")) ?? "";
      expect(inviteLink, "invite link shown in the UI").toMatch(/\/join\/[^/]+$/);
      await dialog.getByRole("button", { name: "Copy link" }).click();
      await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible();
      const copied = await org.evaluate(() => navigator.clipboard.readText()).catch(() => null);
      if (copied !== null) expect(copied).toBe(inviteLink);
      await pause(org, 2000);

      const eventHref = await dialog.getByRole("link", { name: "Open event page" }).getAttribute("href");
      eventSlug = (eventHref ?? "").replace(/^\/events\//, "");
      expect(eventSlug, "event slug from the event page link").not.toBe("");
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
      await expect(dialog).toBeHidden();

      await selectEventTab(org);
      await expect(org.getByRole("heading", { level: 2, name: EVENT_NAME })).toBeVisible({ timeout: 30_000 });
    });

    await test.step("4. Organizer creates two markets", async () => {
      await caption(org, "Organizer: create a 4-outcome market");
      await createMarket(org, timeline, MARKET_1);
      await caption(org, "Organizer: add a Yes/No market");
      await createMarket(org, timeline, MARKET_2);
      await expect(org.getByRole("heading", { name: "Open (2)" })).toBeVisible();
      await pause(org, 2000);
    });

    const attContext = await newGuestContext(browser, testInfo, "attendee", traderKey);
    attendee = await attContext.newPage();
    timeline.register(attendee, "attendee");
    contexts.push({ name: "attendee", context: attContext, page: attendee });
    const att = attendee;

    await test.step("5. Attendee opens the invite link and signs in as a guest", async () => {
      timeline.focus(att);
      await att.goto(inviteLink);
      await caption(att, "Attendee: open the invite link");
      await expect(att.getByText("You’re invited to")).toBeVisible();
      await expect(att.getByRole("heading", { level: 1, name: EVENT_NAME })).toBeVisible();
      await expect(att.getByText(/2 markets are waiting/)).toBeVisible();
      await pause(att, 2000);

      await att.getByRole("link", { name: "Sign in to join" }).click();
      await expect(att).toHaveURL(/\/onboarding\?next=/);
      await caption(att, "Attendee: play as a guest, no wallet extension needed");
      await expect(att.getByRole("heading", { name: "Join the game" })).toBeVisible();
      await pause(att, 1500);
      await att.getByRole("main").getByRole("button", { name: "Play as guest" }).click();

      await caption(att, "Attendee: a quick how-it-works walkthrough");
      await expect(att.getByRole("heading", { name: "Odds are prices" })).toBeVisible({ timeout: 60_000 });
      await pause(att, 1500);
      await att.getByRole("button", { name: "Next" }).click();
      await expect(att.getByRole("heading", { name: "Buy what you believe" })).toBeVisible();
      await pause(att, 1500);
      await att.getByRole("button", { name: "Next" }).click();
      await expect(att.getByRole("heading", { name: "Win when it resolves" })).toBeVisible();
      await pause(att, 1500);
      await att.getByRole("button", { name: "Got it" }).click();

      // Onboarding registers the wallet on chain (gasless) while the walkthrough shows, then
      // shows the grant read back from the chain. It may still be confirming here.
      await caption(att, "Attendee: 1,000 free credits (play money only)");
      const grantHeading = att.getByRole("heading", { name: /credits are yours/ });
      const grantFailed = att.getByRole("heading", { name: "Your free credits didn’t land yet" });
      await timeline.fastForward(att, async () => {
        await expect(grantHeading.or(grantFailed), "signup grant: waiting for registration").toBeVisible({ timeout: TX_TIMEOUT });
      });
      if (await grantFailed.isVisible()) {
        const reason = (await att.getByRole("alert").first().innerText().catch(() => "")).trim();
        throw new Error(`Registering the attendee wallet failed in the app: ${reason}`);
      }
      await expect(grantHeading).toContainText("1,000");
      // The top bar shows the same balance right away.
      await expect.poll(() => readBalance(att), { timeout: 30_000 }).toBe(1000);
      await pause(att, 2500);
      await att.getByRole("button", { name: "Start predicting" }).click();

      await expect(att).toHaveURL(new RegExp(`/events/${escapeRegex(eventSlug)}$`));
      await caption(att, `Attendee: browse the markets at ${EVENT_NAME}`);
      await expect(att.getByRole("heading", { level: 1, name: EVENT_NAME })).toBeVisible();
      await expect(att.getByRole("link", { name: MARKET_1.question })).toBeVisible();
      await expect(att.getByRole("link", { name: MARKET_2.question })).toBeVisible();
      await pause(att, 2500);
    });

    await test.step(`6. Attendee buys ${WINNER} on the Best Overall market`, async () => {
      await caption(att, `Attendee: buy "${WINNER}" shares and watch the odds move`);
      await att.getByRole("link", { name: MARKET_1.question }).click();
      await expect(att.getByRole("heading", { level: 1, name: MARKET_1.question })).toBeVisible();
      market1Url = att.url();
      const before = await outcomePercent(att, WINNER);
      expect(before, "a new 4-outcome market starts near 25%").toBeGreaterThan(15);
      expect(before).toBeLessThan(35);
      await pause(att, 1500);

      await buyOutcome(att, timeline, WINNER, 50);

      await reloadUntil(att, async () => {
        expect(await outcomePercent(att, WINNER), "odds for the bought outcome go up").toBeGreaterThan(before);
        await expect(att.getByText(new RegExp(`You hold [\\d,.]+ ${escapeRegex(WINNER)}`))).toBeVisible({ timeout: 5_000 });
      });
      await caption(att, `Attendee: odds for ${WINNER} moved up, and the position shows`);
      // Onboarding already paid out the 1,000-credit signup grant, so the buy comes out of it.
      await expect.poll(() => readBalance(att), { timeout: 60_000 }).toBeLessThan(1000);
      expect((await readBalance(att)) ?? 0).toBeGreaterThan(940);
      await pause(att, 2500);
    });

    await test.step("7. Attendee buys Yes on the second market", async () => {
      await caption(att, "Attendee: back to the event, buy Yes on the second market");
      await att.getByRole("link", { name: EVENT_NAME }).first().click();
      await expect(att.getByRole("heading", { level: 1, name: EVENT_NAME })).toBeVisible();
      await att.getByRole("link", { name: MARKET_2.question }).click();
      await expect(att.getByRole("heading", { level: 1, name: MARKET_2.question })).toBeVisible();
      market2Url = att.url();
      const balanceBefore = (await readBalance(att)) ?? 0;
      const before = await outcomePercent(att, "Yes");
      expect(before).toBe(50);
      await pause(att, 1500);

      await buyOutcome(att, timeline, "Yes", 30);

      await reloadUntil(att, async () => {
        expect(await outcomePercent(att, "Yes")).toBeGreaterThan(before);
        await expect(att.getByText(/You hold [\d,.]+ Yes/)).toBeVisible({ timeout: 5_000 });
      });
      await expect.poll(() => readBalance(att), { timeout: 60_000 }).toBeLessThan(balanceBefore);
      await pause(att, 2000);
    });

    await test.step("8. Attendee sells part of the Yes position", async () => {
      await caption(att, "Attendee: sell half of the Yes shares");
      const panel = tradePanel(att);
      const heldText = (await att.getByText(/You hold [\d,.]+ Yes/).innerText()).match(/You hold ([\d,.]+) Yes/);
      const heldBefore = parseCredits(heldText?.[1] ?? "0");
      expect(heldBefore).toBeGreaterThan(0);
      const balanceBefore = (await readBalance(att)) ?? 0;

      await panel.getByRole("button", { name: /^sell$/i }).click();
      await panel.getByRole("group", { name: "Outcome" }).getByRole("button", { name: /^Yes\b/ }).click();
      await expect(panel.getByText(/^You hold [\d,.]+$/)).toBeVisible();
      const half = panel.getByRole("button", { name: "50%", exact: true });
      await expect(half).toBeEnabled();
      await half.click();
      const submit = panel.getByRole("button", { name: /^Sell [\d,.]+ Yes$/ });
      await expect(submit).toBeEnabled();
      await pause(att, 1500);
      await submit.click();
      await waitForTx(att, timeline, /^Sold [\d,.]+ Yes/, "Selling Yes");

      await reloadUntil(att, async () => {
        const text = await att.getByText(/You hold [\d,.]+ Yes/).innerText({ timeout: 5_000 });
        const held = parseCredits(text.match(/You hold ([\d,.]+) Yes/)?.[1] ?? "0");
        expect(held, "half the Yes shares are gone").toBeLessThan(heldBefore * 0.75);
        expect(held).toBeGreaterThan(0);
      });
      await expect.poll(() => readBalance(att), { timeout: 60_000 }).toBeGreaterThan(balanceBefore);
      await pause(att, 2000);
    });

    await test.step("9. Attendee checks the portfolio", async () => {
      await caption(att, "Attendee: portfolio with balance and open positions");
      await att.getByRole("banner").getByRole("link", { name: /^Balance [\d,.]+ credits/ }).click();
      await expect(att.getByRole("heading", { level: 1, name: "Portfolio" })).toBeVisible();
      await reloadUntil(att, async () => {
        await expect(att.getByRole("link", { name: new RegExp(escapeRegex(MARKET_1.question)) })).toBeVisible({ timeout: 5_000 });
        await expect(att.getByRole("link", { name: new RegExp(escapeRegex(MARKET_2.question)) })).toBeVisible({ timeout: 5_000 });
      });
      await expect(att.getByRole("link", { name: new RegExp(`${escapeRegex(MARKET_1.question)}.*${escapeRegex(WINNER)}`) })).toBeVisible();
      await pause(att, 3000);
    });

    await test.step("10. Event leaderboard", async () => {
      await caption(att, "Event leaderboard");
      await att.goto(`/events/${eventSlug}/leaderboard`);
      await expect(att.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeVisible();
      await reloadUntil(att, async () => {
        await expect(att.getByText("Your rank")).toBeVisible({ timeout: 5_000 });
      });
      await expect(att.getByRole("table")).toBeVisible();
      await pause(att, 3000);
    });

    await test.step("11. Big-screen live view", async () => {
      await caption(att, "Big-screen view for the projector, refreshes every 5 seconds");
      await att.goto(`/events/${eventSlug}/live`);
      await expect(att.getByRole("heading", { level: 1, name: EVENT_NAME })).toBeVisible();
      await expect(att.getByRole("region", { name: MARKET_1.question })).toBeVisible();
      await expect(att.getByRole("region", { name: "Latest trades" }).getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
      await pause(att, 6000);
    });

    await test.step("12. Organizer closes trading on the first market", async () => {
      timeline.focus(org);
      await org.goto("/organizer");
      await caption(org, "Organizer: close trading on the Best Overall market");
      await selectEventTab(org);
      const row = adminRow(org, MARKET_1.question);
      await expect(row).toBeVisible();
      await pause(org, 1500);
      await row.getByRole("button", { name: "Close early" }).click();
      const dialog = org.getByRole("dialog", { name: "Close trading early?" });
      await expect(dialog).toBeVisible();
      await raiseCaption(org);
      await pause(org, 1000);
      await dialog.getByRole("button", { name: "Close trading" }).click();
      await waitForTx(org, timeline, /^Trading closed/, "Closing the market");

      await reloadUntil(org, async () => {
        await selectEventTab(org);
        const fresh = adminRow(org, MARKET_1.question);
        await expect(fresh.getByText("Awaiting result")).toBeVisible({ timeout: 5_000 });
        await expect(fresh.getByRole("button", { name: "Close early" })).toHaveCount(0);
      });
      await expect(org.getByRole("heading", { name: "Needs a result (1)" })).toBeVisible();
    });

    await test.step(`13. Organizer resolves the first market to ${WINNER}`, async () => {
      await caption(org, `Organizer: post the result, ${WINNER} won`);
      const row = adminRow(org, MARKET_1.question);
      await row.getByRole("button", { name: "Resolve", exact: true }).click();
      const dialog = org.getByRole("dialog", { name: "Post the result" });
      await expect(dialog).toBeVisible();
      await raiseCaption(org);
      await dialog.getByText(WINNER, { exact: true }).click();
      const confirm = dialog.getByRole("button", { name: `Resolve as ${WINNER}` });
      await expect(confirm).toBeEnabled();
      await pause(org, 1500);
      await confirm.click();
      await waitForTx(org, timeline, new RegExp(`^Resolved: ${escapeRegex(WINNER)}`), "Resolving the market");

      await reloadUntil(org, async () => {
        await selectEventTab(org);
        await expect(org.getByRole("heading", { name: "Resolved (1)" })).toBeVisible({ timeout: 5_000 });
        await expect(adminRow(org, MARKET_1.question).getByText(`Resolved: ${WINNER}`)).toBeVisible({ timeout: 5_000 });
      });
      await pause(org, 2000);
    });

    await test.step("14. Attendee claims the winnings", async () => {
      timeline.focus(att);
      await att.goto(market1Url);
      await caption(att, `Attendee: ${WINNER} won, claim the winnings`);
      await reloadUntil(att, async () => {
        await expect(att.getByText(`Resolved: ${WINNER}`)).toBeVisible({ timeout: 5_000 });
        await expect(att.getByText("You called it.")).toBeVisible({ timeout: 5_000 });
      });
      await expect(att.getByText(new RegExp(`${escapeRegex(WINNER)} won\\. Each ${escapeRegex(WINNER)} share pays 1 credit\\.`))).toBeVisible();
      await expect(att.getByRole("main").getByText("Trading closed", { exact: true })).toBeVisible();

      const claimButton = att.getByRole("button", { name: /^Claim [\d,.]+ credits$/ });
      const claimable = parseCredits((await claimButton.innerText()).replace(/^Claim/, ""));
      const heldText = (await att.getByText(new RegExp(`You hold [\\d,.]+ ${escapeRegex(WINNER)}`)).innerText()).match(
        /You hold ([\d,.]+)/,
      );
      // Each winning share pays exactly 1 credit.
      expect(claimable).toBeCloseTo(parseCredits(heldText?.[1] ?? "0"), 1);
      const balanceBefore = (await readBalance(att)) ?? 0;
      await pause(att, 1500);

      await claimButton.click();
      await waitForTx(att, timeline, /^Claimed [\d,.]+ credits/, "Claiming");
      await expect(att.getByRole("button", { name: "Claimed", exact: true })).toBeVisible();
      await expect.poll(() => readBalance(att), { timeout: 60_000 }).toBeGreaterThan(balanceBefore + claimable - 0.02);
      await caption(att, `Attendee: +${Math.round(claimable)} credits added to the balance`);
      await pause(att, 2500);
    });

    await test.step("15. Attendee sees the updated balance and portfolio", async () => {
      await caption(att, "Attendee: portfolio after the payout");
      const balance = (await readBalance(att)) ?? 0;
      await att.getByRole("banner").getByRole("link", { name: /^Balance [\d,.]+ credits/ }).click();
      await expect(att.getByRole("heading", { level: 1, name: "Portfolio" })).toBeVisible();
      const balanceStat = att.locator("dt", { hasText: /^Balance$/ }).locator("xpath=following-sibling::dd[1]");
      const openPositions = att.getByRole("list", { name: "Open positions" });
      const settled = att.getByRole("region", { name: /^Settled/ });
      await reloadUntil(att, async () => {
        const shown = parseCredits(await balanceStat.innerText({ timeout: 5_000 }));
        expect(Math.abs(shown - balance), "portfolio balance matches the top bar").toBeLessThan(0.02);
        // The claimed market moves from the open positions to "Settled"; the Yes position stays open.
        await expect(openPositions.getByRole("link", { name: new RegExp(escapeRegex(MARKET_1.question)) })).toHaveCount(0, {
          timeout: 5_000,
        });
        await expect(openPositions.getByRole("link", { name: new RegExp(escapeRegex(MARKET_2.question)) })).toBeVisible({
          timeout: 5_000,
        });
        await expect(
          settled.getByRole("link", {
            name: new RegExp(`${escapeRegex(MARKET_1.question)}.*${escapeRegex(WINNER)}.*Won · claimed`),
          }),
        ).toBeVisible({ timeout: 5_000 });
      });
      expect(balance, "ends above the 1,000-credit grant after a winning call").toBeGreaterThan(1000);
      await pause(att, 2500);

      await caption(att, "Attendee: the claim is in the history too");
      await att.getByRole("navigation", { name: "Portfolio sections" }).getByRole("link", { name: /^History/ }).click();
      await reloadUntil(att, async () => {
        await expect(att.getByText(`Claimed winnings · ${WINNER} won`)).toBeVisible({ timeout: 5_000 });
      });
      await pause(att, 2500);
      await caption(att, "HackOdds: free to play, built on Solana, open source under MIT");
      await pause(att, 3000);
      await caption(att, null);
      await caption(org, null);
    });
  } finally {
    timeline.finish();
    for (const { context } of contexts) await context.close().catch(() => undefined);
    const videos: Record<string, string> = {};
    for (const { name, page } of contexts) {
      const video = page.video();
      if (!video) continue;
      const path = testInfo.outputPath(`${name}.webm`);
      await video.saveAs(path).catch(() => undefined);
      videos[name] = `${name}.webm`;
      await testInfo.attach(`${name} video`, { path, contentType: "video/webm" }).catch(() => undefined);
    }
    const timelinePath = testInfo.outputPath("timeline.json");
    writeFileSync(
      timelinePath,
      JSON.stringify({ event: EVENT_NAME, eventSlug, inviteLink, market1Url, market2Url, videos, segments: timeline.segments }, null, 2),
    );
    await testInfo.attach("timeline", { path: timelinePath, contentType: "application/json" });
  }
});
