import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { buildSiwsMessage, parseSiwsMessage } from "../../solana/siws";
import { MemoryNonceStore, consumeNonce, issueNonce } from "../nonce-store";
import { createSessionToken, verifySessionToken } from "../session-token";
import { verifySiwsMessage } from "../siws-verify";

const SECRET = "x".repeat(40);
const DOMAIN = "hackodds.test";

function wallet() {
  const secretKey = ed25519.utils.randomSecretKey();
  const publicKey = ed25519.getPublicKey(secretKey);
  return { secretKey, address: bs58.encode(publicKey) };
}

function signIn(opts: { nonce?: string; issuedAt?: string; domain?: string; chainId?: string } = {}) {
  const w = wallet();
  const message = buildSiwsMessage({
    domain: opts.domain ?? DOMAIN,
    address: w.address,
    uri: `https://${DOMAIN}`,
    chainId: opts.chainId ?? "devnet",
    nonce: opts.nonce ?? "0".repeat(32),
    issuedAt: opts.issuedAt ?? new Date().toISOString(),
  });
  const signature = bs58.encode(ed25519.sign(new TextEncoder().encode(message), w.secretKey));
  return { ...w, message, signature };
}

const check = (message: string, signature: string, nowMs?: number) =>
  verifySiwsMessage({ message, signature, expectedDomain: DOMAIN, expectedChainId: "devnet", nowMs });

describe("SIWS message", () => {
  it("round-trips through the parser", () => {
    const { message, address } = signIn();
    expect(parseSiwsMessage(message)?.address).toBe(address);
  });

  it("rejects extra lines", () => {
    const { message } = signIn();
    expect(parseSiwsMessage(`${message}\nResources: evil`)).toBeNull();
  });
});

describe("SIWS signature verification", () => {
  it("accepts a valid signature", () => {
    const { message, signature, address } = signIn();
    const result = check(message, signature);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.fields.address).toBe(address);
  });

  it("rejects a signature from another wallet", () => {
    const a = signIn();
    const b = signIn();
    expect(check(a.message, b.signature).ok).toBe(false);
  });

  it("rejects an edited message", () => {
    const { message, signature } = signIn();
    expect(check(message.replace("Chain ID: devnet", "Chain ID: devnet "), signature).ok).toBe(false);
  });

  it("rejects the wrong domain and chain", () => {
    const d = signIn({ domain: "evil.test" });
    expect(check(d.message, d.signature)).toEqual({ ok: false, error: "Sign-in message is for another domain." });
    const c = signIn({ chainId: "mainnet-beta" });
    expect(check(c.message, c.signature).ok).toBe(false);
  });

  it("rejects stale and future messages", () => {
    const now = Date.now();
    const stale = signIn({ issuedAt: new Date(now - 6 * 60_000).toISOString() });
    expect(check(stale.message, stale.signature, now)).toEqual({ ok: false, error: "Sign-in message expired." });
    const future = signIn({ issuedAt: new Date(now + 5 * 60_000).toISOString() });
    expect(check(future.message, future.signature, now).ok).toBe(false);
  });

  it("rejects garbage signatures", () => {
    const { message } = signIn();
    expect(check(message, "not-base58!").ok).toBe(false);
    expect(check(message, bs58.encode(new Uint8Array(10))).ok).toBe(false);
  });
});

describe("nonces", () => {
  it("can be used once", async () => {
    const store = new MemoryNonceStore();
    const { nonce } = await issueNonce(store);
    expect(await consumeNonce(nonce, store)).toBe(true);
    expect(await consumeNonce(nonce, store)).toBe(false);
  });

  it("expire after 5 minutes", async () => {
    const store = new MemoryNonceStore();
    const now = Date.now();
    const { nonce } = await issueNonce(store, now);
    expect(await consumeNonce(nonce, store, now + 5 * 60_000 + 1)).toBe(false);
  });

  it("unknown or malformed nonces fail", async () => {
    const store = new MemoryNonceStore();
    expect(await consumeNonce("f".repeat(32), store)).toBe(false);
    expect(await consumeNonce("' or 1=1 --", store)).toBe(false);
  });
});

describe("session cookie", () => {
  it("verifies a fresh token", () => {
    const { token } = createSessionToken("Wallet111", SECRET);
    expect(verifySessionToken(token, SECRET)?.sub).toBe("Wallet111");
  });

  it("rejects a tampered payload", () => {
    const { token } = createSessionToken("Wallet111", SECRET);
    const [body, sig] = token.split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    payload.sub = "Attacker";
    const forged = `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
    expect(verifySessionToken(forged, SECRET)).toBeNull();
  });

  it("rejects a tampered signature and a different secret", () => {
    const { token } = createSessionToken("Wallet111", SECRET);
    expect(verifySessionToken(`${token.slice(0, -2)}AA`, SECRET)).toBeNull();
    expect(verifySessionToken(token, "y".repeat(40))).toBeNull();
  });

  it("rejects unsigned and malformed cookies", () => {
    expect(verifySessionToken("Wallet111", SECRET)).toBeNull();
    expect(verifySessionToken("", SECRET)).toBeNull();
    expect(verifySessionToken(undefined, SECRET)).toBeNull();
    expect(verifySessionToken("a.b.c", SECRET)).toBeNull();
  });

  it("expires after its TTL", () => {
    const now = 1_000_000;
    const { token } = createSessionToken("Wallet111", SECRET, now, 60);
    expect(verifySessionToken(token, SECRET, now + 59)).not.toBeNull();
    expect(verifySessionToken(token, SECRET, now + 60)).toBeNull();
  });

  it("refuses to sign with a short secret", () => {
    expect(() => createSessionToken("Wallet111", "short")).toThrow();
    const { token } = createSessionToken("Wallet111", SECRET);
    expect(verifySessionToken(token, "short")).toBeNull();
  });
});
