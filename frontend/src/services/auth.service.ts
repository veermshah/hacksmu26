import { cookies } from "next/headers";
import { mockUsers } from "@/lib/mock-data";
import { AppUser } from "@/types/domain";
import { createServerSupabaseClient } from "@/supabase/server";
import { ensureWalletUser } from "@/services/wallet-user.service";

const MOCK_WALLET_COOKIE = "hackodds_wallet";
const USER_LOOKUP_TIMEOUT_MS = 2500;

function fallbackUser(walletAddress: string): AppUser {
    return (
        mockUsers.find((u) => u.wallet_address === walletAddress) ??
        mockUsers.find((u) => u.role === "user") ??
        mockUsers[0]
    );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timeout = setTimeout(
            () => reject(new Error("Timed out while loading current user.")),
            ms,
        );

        promise
            .then((value) => {
                clearTimeout(timeout);
                resolve(value);
            })
            .catch((error) => {
                clearTimeout(timeout);
                reject(error);
            });
    });
}

export async function getCurrentUser(): Promise<AppUser> {
    const store = await cookies();
    const walletAddress =
        store.get(MOCK_WALLET_COOKIE)?.value ?? "DEV_USER_WALLET_1";

    const supabase = await createServerSupabaseClient();
    if (!supabase) {
        return fallbackUser(walletAddress);
    }

    let data: AppUser | null = null;
    try {
        const query = supabase
            .from("users")
            .select("*")
            .eq("wallet_address", walletAddress)
            .single();
        const result = await withTimeout(
            query as unknown as Promise<{ data: AppUser | null; error: any }>,
            USER_LOOKUP_TIMEOUT_MS,
        );
        data = (result as { data: AppUser | null }).data;
    } catch {
        // Avoid blocking page render if Supabase is unreachable in development.
        return fallbackUser(walletAddress);
    }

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
