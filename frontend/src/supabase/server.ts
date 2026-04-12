import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

export async function createServerSupabaseClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !anon) {
        return null;
    }

    const store = await cookies();

    return createServerClient(url, anon, {
        cookies: {
            getAll() {
                return store.getAll();
            },
            setAll(cookiesToSet) {
                cookiesToSet.forEach(({ name, value, options }) => {
                    store.set(name, value, options);
                });
            },
        },
    });
}

export function createAdminSupabaseClient() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceRole) {
        return null;
    }

    return createClient(url, serviceRole, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
}
