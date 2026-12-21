"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PrivyProvider } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import type { PrivyClientConfig } from "@privy-io/react-auth";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { buildRegisterTransaction, refreshAfterTransaction } from "@/actions/tx-actions";
import { getSolanaRpcUrl, isUsingRpcProxy } from "../../../lib/solana/connection";
import {
  browserStorage,
  createGuestSigner,
  exportGuestWalletJson,
  getOrCreateGuestKeypair,
  isGuestWalletAllowed,
  loadGuestKeypair,
} from "../solana/guest-wallet";
import { buildSiwsMessage } from "../solana/siws";
import { claimSignupGrant as claimGrantFlow, looksAlreadyRegistered, onePerKey, type GrantClaimResult } from "../solana/signup-grant";
import { signAndSend, type TransactionSigner } from "../solana/submit";
import { PrivyBridge, type PrivyBridgeState } from "./privy-bridge";
import {
  SessionContext,
  type ClaimSignupGrantOptions,
  type SessionContextValue,
  type SessionUser,
  type SignInOptions,
  type SignupGrantState,
} from "./session-context";

/**
 * Session provider for HackOdds. Mount it inside the wallet-adapter providers
 * (ConnectionProvider > WalletProvider > WalletModalProvider), e.g. in
 * src/components/providers.tsx:
 *
 *   <WalletContextProvider><HackOddsAuthProvider>{children}</HackOddsAuthProvider></WalletContextProvider>
 *
 * Three ways in, one session path: an external wallet (wallet adapter), Privy (email,
 * Google, GitHub with an embedded Solana wallet) or a guest wallet (a devnet keypair kept
 * in this browser's localStorage, see src/lib/solana/guest-wallet.ts). Either way the
 * wallet signs a SIWS message and the server sets the session cookie. Without
 * NEXT_PUBLIC_PRIVY_APP_ID, email sign-in is not offered.
 */

const PRIVY_APP_ID = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim() || "";

export function isPrivyEnabled(): boolean {
  return PRIVY_APP_ID.length > 0;
}

function wsUrl(httpUrl: string) {
  // The same-origin proxy has no websocket side; Privy then subscribes to public devnet.
  if (isUsingRpcProxy()) return "wss://api.devnet.solana.com";
  return httpUrl.replace(/^http/, "ws");
}

const GUEST_ENABLED = isGuestWalletAllowed();

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    credentials: "same-origin",
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

type Pending = { kind: "adapter" | "privy"; resolve: () => void; reject: (e: unknown) => void } | null;

function SessionCore({ children, privy }: { children: ReactNode; privy: PrivyBridgeState | null }) {
  const adapter = useWallet();
  const modal = useWalletModal();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [status, setStatus] = useState<SessionContextValue["status"]>("loading");
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Pending>(null);
  const inFlight = useRef(false);
  // The guest keypair, once this browser has one (read after mount: localStorage is client-only).
  const [guestKeypair, setGuestKeypair] = useState<ReturnType<typeof loadGuestKeypair>>(null);

  useEffect(() => {
    if (!GUEST_ENABLED) return;
    const storage = browserStorage();
    const existing = storage ? loadGuestKeypair(storage) : null;
    if (existing) setGuestKeypair(existing);
  }, []);

  const guestSigner = useMemo<TransactionSigner | null>(
    () => (guestKeypair ? createGuestSigner(guestKeypair) : null),
    [guestKeypair],
  );

  const adapterSigner = useMemo<TransactionSigner | null>(() => {
    const { publicKey, signMessage, signTransaction } = adapter;
    if (!publicKey || !signMessage || !signTransaction) return null;
    return {
      address: publicKey.toBase58(),
      signMessage: (message) => signMessage(message),
      async signTransaction(bytes) {
        const signed = await signTransaction(Transaction.from(bytes));
        return signed.serialize({ requireAllSignatures: false, verifySignatures: false });
      },
    };
  }, [adapter]);

  /** Reloads the session from the server and returns the signed-in user (or null). */
  const refresh = useCallback(async (): Promise<SessionUser | null> => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store", credentials: "same-origin" });
      const json = (await res.json()) as Partial<SessionUser> & { wallet: string | null };
      if (json.wallet) {
        const next: SessionUser = {
          wallet: json.wallet,
          role: json.role ?? "player",
          displayName: json.displayName ?? null,
          balance: typeof json.balance === "number" ? json.balance : null,
          registered: Boolean(json.registered),
        };
        setUser(next);
        setStatus("authenticated");
        return next;
      }
      setUser(null);
      setStatus("unauthenticated");
      return null;
    } catch {
      setUser(null);
      setStatus("unauthenticated");
      return null;
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const siws = useCallback(
    async (signer: TransactionSigner) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setSigningIn(true);
      setError(null);
      try {
        const { nonce, chainId } = await postJson<{ nonce: string; chainId: string }>("/api/auth/nonce");
        const message = buildSiwsMessage({
          domain: window.location.host,
          address: signer.address,
          uri: window.location.origin,
          chainId,
          nonce,
          issuedAt: new Date().toISOString(),
        });
        const signature = await signer.signMessage(new TextEncoder().encode(message));
        await postJson("/api/auth/verify", { message, signature: bs58.encode(signature) });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Sign-in failed.");
        throw e;
      } finally {
        inFlight.current = false;
        setSigningIn(false);
      }
    },
    [refresh],
  );

  // Finish a sign-in that was waiting on a wallet pick or a Privy login.
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    const signer = p.kind === "adapter" ? adapterSigner : privy?.signer ?? null;
    if (!signer) return;
    pending.current = null;
    siws(signer).then(p.resolve, p.reject);
  }, [adapterSigner, privy?.signer, siws]);

  // The wallet modal was closed without picking a wallet: give up on this sign-in.
  useEffect(() => {
    if (pending.current?.kind === "adapter" && !modal.visible && !adapter.connecting && !adapter.publicKey) {
      const p = pending.current;
      pending.current = null;
      setSigningIn(false);
      p.reject(new Error("No wallet selected."));
    }
  }, [modal.visible, adapter.connecting, adapter.publicKey]);

  const signIn = useCallback(
    (options: SignInOptions = {}) =>
      new Promise<void>((resolve, reject) => {
        if (options.method === "guest") {
          if (!GUEST_ENABLED) return reject(new Error("Guest play is only available on devnet."));
          const storage = browserStorage();
          if (!storage) return reject(new Error("Guest play needs browser storage. Allow site data and try again."));
          let keypair;
          try {
            keypair = getOrCreateGuestKeypair(storage);
          } catch (e) {
            return reject(e);
          }
          setGuestKeypair(keypair);
          return void siws(createGuestSigner(keypair)).then(resolve, reject);
        }
        const wantsEmail = options.method === "email";
        if (!wantsEmail && adapterSigner) return void siws(adapterSigner).then(resolve, reject);
        if (privy && options.method !== "wallet") {
          if (privy.signer && privy.authenticated) return void siws(privy.signer).then(resolve, reject);
          const entry: NonNullable<Pending> = { kind: "privy", resolve, reject };
          pending.current = entry;
          setSigningIn(true);
          privy.login();
          // Privy's modal can be closed without logging in; don't leave the promise hanging.
          setTimeout(() => {
            if (pending.current === entry) {
              pending.current = null;
              setSigningIn(false);
              reject(new Error("Sign-in timed out."));
            }
          }, 5 * 60_000);
          return;
        }
        if (wantsEmail) return reject(new Error("Email sign-in is not configured."));
        pending.current = { kind: "adapter", resolve, reject };
        setSigningIn(true);
        modal.setVisible(true);
      }),
    [adapterSigner, privy, siws, modal],
  );

  const signOut = useCallback(async () => {
    pending.current = null;
    await postJson("/api/auth/logout").catch(() => undefined);
    await adapter.disconnect().catch(() => undefined);
    if (privy?.authenticated) await privy.logout().catch(() => undefined);
    setUser(null);
    setStatus("unauthenticated");
  }, [adapter, privy]);

  const getSigner = useCallback((): TransactionSigner | null => {
    if (!user) return null;
    if (adapterSigner?.address === user.wallet) return adapterSigner;
    if (privy?.signer?.address === user.wallet) return privy.signer;
    if (guestSigner?.address === user.wallet) return guestSigner;
    return null;
  }, [user, adapterSigner, privy?.signer, guestSigner]);

  const isGuest = Boolean(user && guestSigner?.address === user.wallet);

  const exportGuestKey = useCallback(
    () => (guestKeypair ? exportGuestWalletJson(guestKeypair) : null),
    [guestKeypair],
  );

  // Signup grant: one register_user per wallet, shared by onboarding and the app-wide prompt.
  const [claimOnce] = useState(() => onePerKey<GrantClaimResult>());
  const [grantRun, setGrantRun] = useState<{ wallet: string; status: "registering" | "error"; error: string | null } | null>(null);

  const claimSignupGrant = useCallback(
    async (options: ClaimSignupGrantOptions = {}): Promise<GrantClaimResult> => {
      if (!user) throw new Error("Sign in first.");
      if (user.registered) return { status: "already-registered" };
      const signer = getSigner();
      if (!signer) throw new Error("Reconnect the wallet you signed in with.");
      const wallet = user.wallet;
      return claimOnce(wallet, async () => {
        setGrantRun({ wallet, status: "registering", error: null });
        try {
          const result = await claimGrantFlow({
            build: buildRegisterTransaction,
            send: (built) => signAndSend(built, signer, refreshAfterTransaction),
            requireSponsored: options.background,
            isAlreadyRegisteredError: looksAlreadyRegistered,
          });
          // Read the new UserAccount (balance = signup grant) back from chain. The sponsor
          // can answer before confirmation lands everywhere, so give it a few tries.
          for (let attempt = 0; ; attempt++) {
            const fresh = await refresh();
            if (!fresh || fresh.wallet !== wallet || fresh.registered) break;
            if (attempt >= 5) throw new Error("Your credits are still confirming on Solana. Try again in a moment.");
            await new Promise((r) => setTimeout(r, 1_500));
          }
          setGrantRun(null);
          return result;
        } catch (e) {
          setGrantRun({ wallet, status: "error", error: e instanceof Error ? e.message : "Could not add your credits." });
          throw e;
        }
      });
    },
    [user, getSigner, claimOnce, refresh],
  );

  const signupGrant = useMemo<SignupGrantState>(() => {
    if (!user) return { status: "unknown", error: null };
    if (grantRun?.wallet === user.wallet) return { status: grantRun.status, error: grantRun.error };
    return { status: user.registered ? "registered" : "unregistered", error: null };
  }, [user, grantRun]);

  const value = useMemo<SessionContextValue>(
    () => ({
      wallet: user?.wallet ?? null,
      user,
      status,
      signingIn,
      error,
      privyEnabled: Boolean(privy),
      guestEnabled: GUEST_ENABLED,
      isGuest,
      signIn,
      signOut,
      refresh,
      getSigner,
      exportGuestKey,
      signupGrant,
      claimSignupGrant,
    }),
    [user, status, signingIn, error, privy, signIn, signOut, refresh, getSigner, isGuest, exportGuestKey, signupGrant, claimSignupGrant],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function HackOddsAuthProvider({ children }: { children: ReactNode }) {
  const [privy, setPrivy] = useState<PrivyBridgeState | null>(null);
  const onPrivyChange = useCallback((state: PrivyBridgeState) => setPrivy(state), []);

  const privyConfig = useMemo(() => {
    const rpcUrl = getSolanaRpcUrl();
    return {
      loginMethods: ["email", "google", "github"] as ("email" | "google" | "github")[],
      appearance: { walletChainType: "solana-only" as const },
      embeddedWallets: { solana: { createOnLogin: "all-users" as const } },
      externalWallets: { solana: { connectors: toSolanaWalletConnectors({ shouldAutoConnect: false }) } },
      solana: {
        rpcs: {
          "solana:devnet": {
            rpc: createSolanaRpc(rpcUrl),
            rpcSubscriptions: createSolanaRpcSubscriptions(wsUrl(rpcUrl)),
            blockExplorerUrl: "https://explorer.solana.com/?cluster=devnet",
          },
        },
        // Privy's types come from its own copy of @solana/kit; the runtime objects are compatible.
      } as unknown as PrivyClientConfig["solana"],
    };
  }, []);

  if (!isPrivyEnabled()) return <SessionCore privy={null}>{children}</SessionCore>;

  return (
    <PrivyProvider appId={PRIVY_APP_ID} config={privyConfig}>
      <PrivyBridge onChange={onPrivyChange} />
      <SessionCore privy={privy}>{children}</SessionCore>
    </PrivyProvider>
  );
}

export { useSessionContext } from "./session-context";
