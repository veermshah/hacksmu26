import { NextResponse } from "next/server";

const DEV_WALLET = "DEV_USER_WALLET_1";

export async function POST(request: Request) {
    const body = (await request.json()) as { walletAddress?: string };
    const walletAddress = body.walletAddress?.trim() || DEV_WALLET;

    const response = NextResponse.json({ ok: true, walletAddress });
    response.cookies.set("hackodds_wallet", walletAddress, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: false,
    });

    return response;
}
