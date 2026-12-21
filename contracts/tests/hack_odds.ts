// Integration tests for the hack_odds program on a local validator.
// Run with `anchor test` (Anchor.toml loads the program as upgradeable so
// initialize_config can check the upgrade authority).
//
// The provider wallet plays three parts: upgrade authority / admin, and the
// fee and rent payer for every user (as the server's sponsor wallet would).
// Players never hold SOL.

import * as anchor from "@coral-xyz/anchor";
import { BN, Program } from "@coral-xyz/anchor";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { assert } from "chai";

import type { HackOdds } from "../target/types/hack_odds";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Read JSON with fs: newer Node versions load .ts tests as ES modules, where a bare
// JSON import needs an import attribute that ts-node and tsc don't emit.
// Paths are relative to contracts/, where `anchor test` runs.
const readJson = (p: string) => JSON.parse(readFileSync(resolve(process.cwd(), p), "utf8"));
const idl = readJson("target/idl/hack_odds.json");
const vectors = readJson("../docs/lmsr-vectors.json") as typeof import("../../docs/lmsr-vectors.json");

const BPF_LOADER_UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const ONE = 1_000_000; // 1 credit or 1 share in micro-units
const GRANT = 1_000 * ONE;
const B = 100 * ONE; // liquidity parameter used by the golden vectors below

const sha256 = (s: string): number[] => [...createHash("sha256").update(s).digest()];

/** Asserts that `p` fails with the given program error name (or a substring of the logs). */
async function expectError(p: Promise<unknown>, code: string): Promise<void> {
  try {
    await p;
  } catch (e) {
    const err = e as { error?: { errorCode?: { code?: string } }; logs?: string[]; message?: string };
    const got = err.error?.errorCode?.code;
    const text = `${got ?? ""} ${err.message ?? ""} ${(err.logs ?? []).join("\n")}`;
    assert.include(text, code, `expected ${code}, got: ${text.slice(0, 500)}`);
    return;
  }
  assert.fail(`expected the transaction to fail with ${code}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("hack_odds", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new Program<HackOdds>(idl as HackOdds, provider);
  const programId = program.programId;
  const sponsor = provider.wallet as anchor.Wallet; // pays fees and rent
  const admin = sponsor.payer; // upgrade authority under `anchor test`

  const organizer = Keypair.generate();
  const alice = Keypair.generate();
  const bob = Keypair.generate();
  const stranger = Keypair.generate();

  const pda = (...seeds: (Buffer | Uint8Array)[]) =>
    PublicKey.findProgramAddressSync(seeds, programId)[0];
  const configPda = pda(Buffer.from("config"));
  const userPda = (k: PublicKey) => pda(Buffer.from("user"), k.toBuffer());
  const organizerPda = (k: PublicKey) => pda(Buffer.from("organizer"), k.toBuffer());
  const marketPda = (slugHash: number[]) => pda(Buffer.from("market"), Buffer.from(slugHash));
  const positionPda = (m: PublicKey, k: PublicKey) =>
    pda(Buffer.from("position"), m.toBuffer(), k.toBuffer());
  const programData = PublicKey.findProgramAddressSync(
    [programId.toBuffer()],
    BPF_LOADER_UPGRADEABLE,
  )[0];

  const slug = `submissions-300-${Date.now()}`;
  const slugHash = sha256(slug);
  const market = marketPda(slugHash);

  const balanceOf = async (k: PublicKey) =>
    (await program.account.userAccount.fetch(userPda(k))).balance.toNumber();

  const register = (user: Keypair) =>
    program.methods
      .registerUser()
      .accountsPartial({
        payer: sponsor.publicKey,
        user: user.publicKey,
        config: configPda,
        userAccount: userPda(user.publicKey),
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc();

  const buy = (user: Keypair, m: PublicKey, outcome: number, shares: number, maxCost: number | BN) =>
    program.methods
      .buy(outcome, new BN(shares), BN.isBN(maxCost) ? maxCost : new BN(maxCost))
      .accountsPartial({
        payer: sponsor.publicKey,
        user: user.publicKey,
        userAccount: userPda(user.publicKey),
        market: m,
        position: positionPda(m, user.publicKey),
        systemProgram: SystemProgram.programId,
      })
      .signers([user])
      .rpc();

  const sell = (user: Keypair, m: PublicKey, outcome: number, shares: number, minProceeds: number) =>
    program.methods
      .sell(outcome, new BN(shares), new BN(minProceeds))
      .accountsPartial({
        payer: sponsor.publicKey,
        user: user.publicKey,
        userAccount: userPda(user.publicKey),
        market: m,
        position: positionPda(m, user.publicKey),
      })
      .signers([user])
      .rpc();

  const claim = (user: Keypair, m: PublicKey) =>
    program.methods
      .claim()
      .accountsPartial({
        payer: sponsor.publicKey,
        user: user.publicKey,
        userAccount: userPda(user.publicKey),
        market: m,
        position: positionPda(m, user.publicKey),
      })
      .signers([user])
      .rpc();

  const createMarket = (
    creator: Keypair,
    hash: number[],
    closeTime: number,
    withOrganizer: boolean,
    labels = ["Yes", "No"],
    b = B,
  ) =>
    program.methods
      .createMarket(hash, "Will submissions pass 300?", labels, new BN(b), new BN(closeTime))
      .accountsPartial({
        payer: sponsor.publicKey,
        creator: creator.publicKey,
        config: configPda,
        organizer: withOrganizer ? organizerPda(creator.publicKey) : null,
        market: marketPda(hash),
        systemProgram: SystemProgram.programId,
      })
      .signers(creator === admin ? [] : [creator])
      .rpc();

  const closeMarket = (who: Keypair, m: PublicKey) =>
    program.methods
      .closeMarket()
      .accountsPartial({ payer: sponsor.publicKey, authority: who.publicKey, config: configPda, market: m })
      .signers(who === admin ? [] : [who])
      .rpc();

  const resolveMarket = (who: Keypair, m: PublicKey, outcome: number) =>
    program.methods
      .resolveMarket(outcome)
      .accountsPartial({ payer: sponsor.publicKey, authority: who.publicKey, config: configPda, market: m })
      .signers(who === admin ? [] : [who])
      .rpc();

  const expectInvariant = async (m: PublicKey) => {
    const mk = await program.account.market.fetch(m);
    const q = mk.q.map((x) => BigInt(x.toString()));
    const pool = BigInt(mk.pool.toString());
    const required =
      "resolved" in mk.status && mk.winningOutcome !== null
        ? q[mk.winningOutcome]
        : q.reduce((a, b) => (a > b ? a : b), 0n);
    assert.isTrue(pool >= required, `pool ${pool} < required ${required}`);
  };

  describe("config", () => {
    const initConfig = (authority: Keypair) =>
      program.methods
        .initializeConfig(new BN(GRANT), new BN(1_000_000 * ONE))
        .accountsPartial({
          payer: sponsor.publicKey,
          authority: authority.publicKey,
          config: configPda,
          program: programId,
          programData,
          systemProgram: SystemProgram.programId,
        })
        .signers(authority === admin ? [] : [authority]);

    it("refuses a signer that is not the upgrade authority", async () => {
      await expectError(initConfig(stranger).rpc(), "Unauthorized");
    });

    it("lets the upgrade authority initialize once", async () => {
      await initConfig(admin).rpc();
      const config = await program.account.config.fetch(configPda);
      assert.isTrue(config.admin.equals(admin.publicKey));
      assert.equal(config.signupGrant.toNumber(), GRANT);
      assert.equal(config.totalUsers.toNumber(), 0);
      await expectError(initConfig(admin).rpc(), "already in use");
    });
  });

  describe("users and organizers", () => {
    it("grants signup credits once per user, with rent paid by the sponsor", async () => {
      for (const u of [alice, bob, organizer]) {
        await register(u);
        assert.equal(await balanceOf(u.publicKey), GRANT);
        assert.equal(await provider.connection.getBalance(u.publicKey), 0);
      }
      await expectError(register(alice), "already in use");
      assert.equal(await balanceOf(alice.publicKey), GRANT);
      const config = await program.account.config.fetch(configPda);
      assert.equal(config.totalUsers.toNumber(), 3);
    });

    const setOrganizer = (signer: Keypair, who: PublicKey, active: boolean) =>
      program.methods
        .setOrganizer(active)
        .accountsPartial({
          payer: sponsor.publicKey,
          admin: signer.publicKey,
          config: configPda,
          organizerAuthority: who,
          organizer: organizerPda(who),
          systemProgram: SystemProgram.programId,
        })
        .signers(signer === admin ? [] : [signer])
        .rpc();

    it("only the admin approves organizers", async () => {
      await expectError(setOrganizer(stranger, stranger.publicKey, true), "Unauthorized");
      await setOrganizer(admin, organizer.publicKey, true);
      const org = await program.account.organizer.fetch(organizerPda(organizer.publicKey));
      assert.isTrue(org.active);
      assert.isTrue(org.approvedBy.equals(admin.publicKey));
    });
  });

  describe("market lifecycle", () => {
    const closeTime = () => Math.floor(Date.now() / 1000) + 3600;

    it("refuses market creation by a wallet that is not admin or organizer", async () => {
      await expectError(createMarket(stranger, sha256(`${slug}-x`), closeTime(), false), "Unauthorized");
    });

    it("validates market arguments", async () => {
      await expectError(createMarket(organizer, sha256(`${slug}-1`), closeTime(), true, ["Only"]), "InvalidOutcomeCount");
      await expectError(
        createMarket(organizer, sha256(`${slug}-2`), closeTime(), true, ["Yes", "x".repeat(33)]),
        "LabelTooLong",
      );
      await expectError(
        createMarket(organizer, sha256(`${slug}-3`), closeTime(), true, ["Yes", "No"], 1_000_000 * ONE + 1),
        "LiquidityTooHigh",
      );
      await expectError(createMarket(organizer, sha256(`${slug}-4`), 1, true), "InvalidCloseTime");
    });

    it("an organizer creates a market funded with ceil(b ln n)", async () => {
      await createMarket(organizer, slugHash, closeTime(), true);
      const mk = await program.account.market.fetch(market);
      const expected = vectors.subsidy.find((s) => s.b === String(B) && s.outcomes === 2)!;
      assert.equal(mk.subsidy.toString(), expected.subsidy);
      assert.equal(mk.pool.toString(), expected.subsidy);
      assert.deepEqual(
        mk.q.map((x) => x.toNumber()),
        [0, 0],
      );
      assert.isTrue(mk.creator.equals(organizer.publicKey));
      assert.equal(mk.outcomeLabels.length, 2);
      assert.isTrue("open" in mk.status);
    });

    it("the admin creates a market without an organizer account", async () => {
      await createMarket(admin, sha256(`${slug}-admin`), closeTime(), false, ["A", "B", "C"]);
    });

    it("buy matches the golden vector and respects max_cost", async () => {
      const v = vectors.trades.find(
        (t) => t.b === String(B) && t.q.join() === "0,0" && t.outcome === 1 && t.shares === "50000000",
      )!;
      const cost = Number(v.buy_cost);
      await expectError(buy(alice, market, 1, 50 * ONE, cost - 1), "SlippageExceeded");
      const before = await balanceOf(alice.publicKey);
      await buy(alice, market, 1, 50 * ONE, cost);
      assert.equal(before - (await balanceOf(alice.publicKey)), cost);
      const pos = await program.account.position.fetch(positionPda(market, alice.publicKey));
      assert.deepEqual(
        pos.shares.map((x) => x.toNumber()),
        [0, 50 * ONE],
      );
      assert.equal(pos.costBasis.toNumber(), cost);
      await expectInvariant(market);
    });

    it("buy fails without enough credits or with a bad outcome", async () => {
      await expectError(buy(bob, market, 0, 100_000 * ONE, new BN("18446744073709551615")), "InsufficientBalance");
      await expectError(buy(bob, market, 2, ONE, 10 * ONE), "InvalidOutcome");
      await expectError(buy(bob, market, 0, 0, 10 * ONE), "ZeroAmount");
    });

    it("a buy then sell round trip never returns more than it cost", async () => {
      const start = await balanceOf(bob.publicKey);
      await buy(bob, market, 0, 80 * ONE, GRANT);
      await expectError(sell(bob, market, 0, 80 * ONE + 1, 0), "InsufficientShares");
      await expectError(sell(bob, market, 0, 80 * ONE, GRANT), "SlippageExceeded");
      for (let i = 0; i < 4; i++) {
        await sell(bob, market, 0, 20 * ONE, 0);
        await expectInvariant(market);
      }
      assert.isAtMost(await balanceOf(bob.publicKey), start);
    });

    it("bob takes a position on the losing side", async () => {
      await buy(bob, market, 0, 30 * ONE, GRANT);
      await expectInvariant(market);
    });

    it("only the creator or admin can close before close_time", async () => {
      await expectError(closeMarket(stranger, market), "Unauthorized");
      await closeMarket(organizer, market);
      const mk = await program.account.market.fetch(market);
      assert.isTrue("closed" in mk.status);
      await expectError(buy(alice, market, 1, ONE, GRANT), "MarketNotOpen");
      await expectError(closeMarket(admin, market), "MarketNotOpen");
    });

    it("anyone can close once close_time has passed", async () => {
      const hash = sha256(`${slug}-short`);
      await createMarket(organizer, hash, Math.floor(Date.now() / 1000) + 2, true);
      let closed = false;
      for (let i = 0; i < 20 && !closed; i++) {
        await sleep(1000);
        try {
          await closeMarket(stranger, marketPda(hash));
          closed = true;
        } catch {
          // validator clock has not reached close_time yet
        }
      }
      assert.isTrue(closed, "stranger could not close after close_time");
    });

    it("only the creator or admin resolves, and only a closed market", async () => {
      await expectError(resolveMarket(stranger, market, 1), "Unauthorized");
      await expectError(resolveMarket(organizer, market, 2), "InvalidOutcome");
      await expectError(claim(alice, market), "MarketNotResolved");
      await resolveMarket(organizer, market, 1);
      const mk = await program.account.market.fetch(market);
      assert.equal(mk.winningOutcome, 1);
      assert.isNotNull(mk.resolvedAt);
      await expectInvariant(market);
    });

    it("winners claim one credit per share, once; losers have nothing to claim", async () => {
      const before = await balanceOf(alice.publicKey);
      await claim(alice, market);
      assert.equal((await balanceOf(alice.publicKey)) - before, 50 * ONE);
      await expectError(claim(alice, market), "AlreadyClaimed");
      await expectError(claim(bob, market), "NothingToClaim");
      const mk = await program.account.market.fetch(market);
      assert.equal(mk.q[1].toNumber(), 0);
      await expectInvariant(market);
    });
  });
});
