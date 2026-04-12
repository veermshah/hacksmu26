import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { ensureSignupGrant } from "@/lib/solana/server-faucet";

export async function POST(request: Request) {
    try {
        const body = (await request.json()) as { walletAddress?: string };
        const walletAddress = body.walletAddress?.trim();

        if (!walletAddress) {
            return NextResponse.json(
                { ok: false, error: "walletAddress is required." },
                { status: 400 },
            );
        }

        new PublicKey(walletAddress);

        const result = await ensureSignupGrant(walletAddress);

        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Unable to fund wallet with SHC.";
        console.error("SHC faucet failed:", message);

        return NextResponse.json(
            { ok: false, error: message },
            { status: 500 },
        );
    }
}
