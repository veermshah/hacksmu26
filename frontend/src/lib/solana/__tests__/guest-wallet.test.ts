import { ed25519 } from "@noble/curves/ed25519.js";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { verifySiwsMessage } from "../../server/siws-verify";
import {
  GUEST_WALLET_STORAGE_KEY,
  clearGuestWallet,
  createGuestSigner,
  exportGuestWalletJson,
  getOrCreateGuestKeypair,
  isGuestWalletAllowed,
  loadGuestKeypair,
  parseGuestSecret,
  type KeyValueStorage,
} from "../guest-wallet";
import { buildSiwsMessage } from "../siws";

class MemoryStorage implements KeyValueStorage {
  readonly map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe("guest wallet: network gate", () => {
  it("is allowed on devnet, testnet, localnet and when unset", () => {
    for (const n of [undefined, "", "devnet", "DEVNET", "testnet", "localnet"]) expect(isGuestWalletAllowed(n)).toBe(true);
  });
  it("is refused on mainnet", () => {
    for (const n of ["mainnet-beta", "Mainnet-Beta", "mainnet"]) expect(isGuestWalletAllowed(n)).toBe(false);
  });
  it("refuses to create or load a key on mainnet", () => {
    const storage = new MemoryStorage();
    expect(() => getOrCreateGuestKeypair(storage, "mainnet-beta")).toThrow(/devnet/i);
    storage.setItem(GUEST_WALLET_STORAGE_KEY, JSON.stringify(Array.from(Keypair.generate().secretKey)));
    expect(loadGuestKeypair(storage, "mainnet-beta")).toBeNull();
  });
});

describe("guest wallet: persistence", () => {
  it("uses a documented, versioned localStorage key", () => {
    expect(GUEST_WALLET_STORAGE_KEY).toBe("hackodds.guestWallet.v1");
  });

  it("creates a keypair once and stores it as a JSON array of 64 numbers", () => {
    const storage = new MemoryStorage();
    expect(loadGuestKeypair(storage)).toBeNull();
    const kp = getOrCreateGuestKeypair(storage);
    const stored = JSON.parse(storage.getItem(GUEST_WALLET_STORAGE_KEY)!);
    expect(Array.isArray(stored)).toBe(true);
    expect(stored).toHaveLength(64);
    expect(stored.every((n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 255)).toBe(true);
    expect(Keypair.fromSecretKey(Uint8Array.from(stored)).publicKey.equals(kp.publicKey)).toBe(true);
  });

  it("reuses an existing keypair (so a test harness can pre-seed one)", () => {
    const storage = new MemoryStorage();
    const seeded = Keypair.generate();
    storage.setItem(GUEST_WALLET_STORAGE_KEY, JSON.stringify(Array.from(seeded.secretKey)));
    expect(getOrCreateGuestKeypair(storage).publicKey.equals(seeded.publicKey)).toBe(true);
    expect(getOrCreateGuestKeypair(storage).publicKey.equals(seeded.publicKey)).toBe(true);
    expect(loadGuestKeypair(storage)?.publicKey.equals(seeded.publicKey)).toBe(true);
  });

  it("rejects malformed or inconsistent stored keys", () => {
    const good = Array.from(Keypair.generate().secretKey);
    const tampered = [...good];
    tampered[40] = (tampered[40] + 1) % 256; // public half no longer matches the seed
    for (const raw of [
      "",
      "not json",
      "{}",
      "[1,2,3]",
      JSON.stringify(good.slice(0, 63)),
      JSON.stringify([...good.slice(0, 63), 256]),
      JSON.stringify([...good.slice(0, 63), 1.5]),
      JSON.stringify(tampered),
    ]) {
      expect(parseGuestSecret(raw)).toBeNull();
    }
    expect(parseGuestSecret(JSON.stringify(good))).toEqual(Uint8Array.from(good));
  });

  it("replaces a corrupt stored key instead of crashing", () => {
    const storage = new MemoryStorage();
    storage.setItem(GUEST_WALLET_STORAGE_KEY, "garbage");
    const kp = getOrCreateGuestKeypair(storage);
    expect(parseGuestSecret(storage.getItem(GUEST_WALLET_STORAGE_KEY)!)).toEqual(kp.secretKey);
  });

  it("exports the same JSON array format and can be cleared", () => {
    const storage = new MemoryStorage();
    const kp = getOrCreateGuestKeypair(storage);
    expect(JSON.parse(exportGuestWalletJson(kp))).toEqual(Array.from(kp.secretKey));
    clearGuestWallet(storage);
    expect(storage.getItem(GUEST_WALLET_STORAGE_KEY)).toBeNull();
  });

  it("tolerates storage that throws (private mode)", () => {
    const broken: KeyValueStorage = {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      },
      removeItem() {
        throw new Error("denied");
      },
    };
    expect(loadGuestKeypair(broken)).toBeNull();
    expect(() => getOrCreateGuestKeypair(broken)).toThrow(/browser storage/i);
  });
});

describe("guest wallet: signing", () => {
  it("signs a SIWS message the server accepts", async () => {
    const signer = createGuestSigner(Keypair.generate());
    const message = buildSiwsMessage({
      domain: "hackodds.test",
      address: signer.address,
      uri: "https://hackodds.test",
      chainId: "devnet",
      nonce: "a".repeat(32),
      issuedAt: new Date().toISOString(),
    });
    const signature = await signer.signMessage(new TextEncoder().encode(message));
    expect(signature).toHaveLength(64);
    const check = verifySiwsMessage({
      message,
      signature: bs58.encode(signature),
      expectedDomain: "hackodds.test",
      expectedChainId: "devnet",
    });
    expect(check).toMatchObject({ ok: true, fields: { address: signer.address } });
  });

  it("partially signs a serialized legacy transaction, leaving the sponsor slot empty", async () => {
    const guest = Keypair.generate();
    const sponsor = Keypair.generate();
    const signer = createGuestSigner(guest);
    const tx = new Transaction({ feePayer: sponsor.publicKey, blockhash: bs58.encode(new Uint8Array(32).fill(7)), lastValidBlockHeight: 100 });
    tx.add(SystemProgram.transfer({ fromPubkey: guest.publicKey, toPubkey: new PublicKey(sponsor.publicKey), lamports: 1 }));
    const unsigned = tx.serialize({ requireAllSignatures: false, verifySignatures: false });

    const signed = Transaction.from(await signer.signTransaction(unsigned));
    const bySigner = new Map(signed.signatures.map((s) => [s.publicKey.toBase58(), s.signature]));
    expect(bySigner.get(sponsor.publicKey.toBase58())).toBeNull();
    const sig = bySigner.get(guest.publicKey.toBase58());
    expect(sig).toBeTruthy();
    expect(ed25519.verify(sig!, signed.serializeMessage(), guest.publicKey.toBytes())).toBe(true);
  });

  it("refuses to sign a transaction it is not a signer of", async () => {
    const signer = createGuestSigner(Keypair.generate());
    const other = Keypair.generate();
    const tx = new Transaction({ feePayer: other.publicKey, blockhash: bs58.encode(new Uint8Array(32).fill(1)), lastValidBlockHeight: 1 });
    tx.add(SystemProgram.transfer({ fromPubkey: other.publicKey, toPubkey: other.publicKey, lamports: 1 }));
    await expect(signer.signTransaction(tx.serialize({ requireAllSignatures: false, verifySignatures: false }))).rejects.toThrow(
      /not a signer/i,
    );
  });
});
