import { NextResponse } from "next/server";
import { placeTrade } from "@/services/trade-engine.service";

export async function POST(request: Request) {
    const body = (await request.json()) as {
        userId: string;
        marketId: string;
        outcomeId: string;
        quantity: number;
    };

    const result = await placeTrade(body);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
