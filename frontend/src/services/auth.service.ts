import { cookies } from "next/headers";
import { mockUsers } from "@/lib/mock-data";
import { AppUser } from "@/types/domain";
import { createServerSupabaseClient } from "@/supabase/server";
import { ensureWalletUser } from "@/services/wallet-user.service";

const MOCK_WALLET_COOKIE = "hackodds_wallet";

export async function getCurrentUser(): Promise<AppUser> {
    const store = await cookies();
    const walletAddress =
        store.get(MOCK_WALLET_COOKIE)?.value ?? "DEV_USER_WALLET_1";

    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return (
            mockUsers.find((u) => u.wallet_address === walletAddress) ??
            mockUsers.find((u) => u.role === "user") ??
            mockUsers[0]
        );
    }

    const { data } = await supabase
        .from("users")
        .select("*")
        .eq("wallet_address", walletAddress)
        .single();

    if (!data) {
        try {
            const ensured = await ensureWalletUser(walletAddress);
            if (ensured) {
                return ensured;
            }
        } catch {
            // Fall back cleanly when wallet auto-provisioning is unavailable.
        }

        const fallback =
            mockUsers.find((u) => u.wallet_address === walletAddress) ??
            mockUsers[1];
        return fallback;
    }

    return data as AppUser;
}
