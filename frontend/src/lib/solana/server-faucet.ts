import { getMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { Connection, Keypair, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const DEFAULT_SIGNUP_GRANT = 5;
const DEFAULT_CLUSTER = "devnet";

function getServerRpcUrl(): string {
    const configured =
        process.env.SOLANA_RPC_URL ?? process.env.NEXT_PUBLIC_SOLANA_RPC_URL;

    if (configured && configured.length > 0) {
        return configured;
    }

    return clusterApiUrl(DEFAULT_CLUSTER);
}

function getShcMintAddress(): string {
    const mint = process.env.SHC_MINT ?? process.env.NEXT_PUBLIC_SHC_MINT;
    if (!mint) {
        throw new Error("Missing SHC_MINT or NEXT_PUBLIC_SHC_MINT.");
    }

    return mint;
}

function expandHome(pathValue: string): string {
    return pathValue.startsWith("~/")
        ? resolve(homedir(), pathValue.slice(2))
        : pathValue;
}

function loadPayer(): Keypair {
    const payerSecret = process.env.SOLANA_PAYER_SECRET;
    if (payerSecret) {
        return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(payerSecret) as number[]));
    }

    const keypairPath = expandHome(
        process.env.SOLANA_KEYPAIR_PATH ?? "~/.config/solana/id.json",
    );
    if (!existsSync(keypairPath)) {
        throw new Error(
            `Missing SHC faucet signer. Set SOLANA_KEYPAIR_PATH or SOLANA_PAYER_SECRET, or place a keypair at ${keypairPath}.`,
        );
    }

    const secret = JSON.parse(readFileSync(keypairPath, "utf8")) as number[];

    return Keypair.fromSecretKey(Uint8Array.from(secret));
}

function getSignupGrantTokens(): number {
    const raw = Number(process.env.SHC_SIGNUP_GRANT_AMOUNT ?? DEFAULT_SIGNUP_GRANT);
    if (!Number.isFinite(raw) || raw <= 0) {
        throw new Error("SHC_SIGNUP_GRANT_AMOUNT must be a positive number.");
    }

    return raw;
}

function toBaseUnits(tokens: number, decimals: number): bigint {
    const multiplier = 10 ** decimals;
    return BigInt(Math.round(tokens * multiplier));
}

export type EnsureSignupGrantResult = {
    minted: boolean;
    walletAddress: string;
    uiAmount: number;
    mintedUiAmount: number;
    signature: string | null;
};

export async function ensureSignupGrant(
    walletAddress: string,
): Promise<EnsureSignupGrantResult> {
    const owner = new PublicKey(walletAddress);
    const payer = loadPayer();
    const connection = new Connection(getServerRpcUrl(), "confirmed");
    const mint = new PublicKey(getShcMintAddress());
    const mintInfo = await getMint(connection, mint);
    const signupGrantUi = getSignupGrantTokens();
    const grantBaseUnits = toBaseUnits(signupGrantUi, mintInfo.decimals);

    const tokenAccount = await getOrCreateAssociatedTokenAccount(
        connection,
        payer,
        mint,
        owner,
    );

    const currentAmount = tokenAccount.amount;
    if (currentAmount >= grantBaseUnits) {
        return {
            minted: false,
            walletAddress,
            uiAmount: Number(currentAmount) / 10 ** mintInfo.decimals,
            mintedUiAmount: 0,
            signature: null,
        };
    }

    const topUpAmount = grantBaseUnits - currentAmount;
    const signature = await mintTo(
        connection,
        payer,
        mint,
        tokenAccount.address,
        payer,
        topUpAmount,
    );

    const nextAmount = currentAmount + topUpAmount;

    return {
        minted: true,
        walletAddress,
        uiAmount: Number(nextAmount) / 10 ** mintInfo.decimals,
        mintedUiAmount: Number(topUpAmount) / 10 ** mintInfo.decimals,
        signature,
    };
}
