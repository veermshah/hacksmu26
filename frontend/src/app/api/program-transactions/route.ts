import { NextResponse } from "next/server";
import { getProgramTransactionsPage } from "@/services/markets.service";

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const cursor = searchParams.get("cursor") ?? undefined;
    const limitParam = Number(searchParams.get("limit") ?? "25");
    const limit = Number.isFinite(limitParam) ? limitParam : 25;

    const page = await getProgramTransactionsPage(cursor, limit);
    return NextResponse.json(page);
}
