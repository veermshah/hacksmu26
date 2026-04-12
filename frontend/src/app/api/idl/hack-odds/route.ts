import { NextResponse } from "next/server";
import { getBundledHackOddsIdl } from "../../../../../lib/solana/idl";

export async function GET() {
  return NextResponse.json(getBundledHackOddsIdl());
}
