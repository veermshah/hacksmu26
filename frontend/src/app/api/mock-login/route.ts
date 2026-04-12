import { NextResponse } from "next/server";

export async function POST(request: Request) {
    const body = (await request.json()) as { walletAddress?: string };
    const walletAddress = body.walletAddress || "DEV_USER_WALLET_1";

    const response = NextResponse.json({ ok: true, walletAddress });
    response.cookies.set("hackodds_wallet", walletAddress, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: false,
    });

    return response;
}
