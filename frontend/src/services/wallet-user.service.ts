import { PublicKey } from "@solana/web3.js";
import {
    createAdminSupabaseClient,
    createServerSupabaseClient,
} from "@/supabase/server";
import { AppUser } from "@/types/domain";

function buildUsername(walletAddress: string): string {
    return `Trader-${walletAddress.slice(0, 4)}${walletAddress.slice(-4)}`;
}

function isProvisionableWallet(walletAddress: string): boolean {
    if (!walletAddress || walletAddress.startsWith("DEV_")) {
        return false;
    }

    try {
        new PublicKey(walletAddress);
        return true;
    } catch {
        return false;
    }
}

export async function ensureWalletUser(
    walletAddress: string,
): Promise<AppUser | null> {
    if (!isProvisionableWallet(walletAddress)) {
        return null;
    }

    const readClient = await createServerSupabaseClient();
    if (!readClient) {
        return null;
    }

    const { data: existing } = await readClient
        .from("users")
        .select("*")
        .eq("wallet_address", walletAddress)
        .maybeSingle();

    if (existing) {
        return existing as AppUser;
    }

    const adminClient = createAdminSupabaseClient();
    if (!adminClient) {
        return null;
    }

    const { data: created, error } = await adminClient
        .from("users")
        .insert({
            wallet_address: walletAddress,
            username: buildUsername(walletAddress),
            role: "user",
        })
        .select("*")
        .single();

    if (error || !created) {
        throw new Error(error?.message ?? "Failed to create user for wallet.");
    }

    await adminClient.from("user_balances").upsert(
        {
            user_id: created.id,
            balance: 0,
        },
        { onConflict: "user_id" },
    );

    return created as AppUser;
}
