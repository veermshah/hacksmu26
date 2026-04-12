import { NextResponse } from "next/server";
import { ensureWalletUser } from "@/services/wallet-user.service";

export async function POST(request: Request) {
    const body = (await request.json()) as { walletAddress?: string };
    const walletAddress = body.walletAddress || "DEV_USER_WALLET_1";
    let provisioningError: string | null = null;

    if (!walletAddress.startsWith("DEV_")) {
        try {
            await ensureWalletUser(walletAddress);
        } catch (error) {
            provisioningError =
                error instanceof Error
                    ? error.message
                    : "Failed to provision wallet user.";
            console.error("Wallet user provisioning failed:", provisioningError);
        }
    }

    const response = NextResponse.json({
        ok: provisioningError === null,
        walletAddress,
        provisioningError,
    });
    response.cookies.set("hackodds_wallet", walletAddress, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: false,
    });

    return response;
}
