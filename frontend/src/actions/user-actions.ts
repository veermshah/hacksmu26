"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/supabase/server";
import { getCurrentUser } from "@/services/auth.service";

const usernameSchema = z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .max(24, "Username must be 24 characters or fewer.")
    .regex(
        /^[a-zA-Z0-9_]+$/,
        "Username can only use letters, numbers, and underscores.",
    );

export async function updateUsernameAction(formData: FormData) {
    const parsed = usernameSchema.safeParse(formData.get("username"));
    if (!parsed.success) {
        return {
            ok: false,
            message: parsed.error.issues[0]?.message ?? "Invalid username.",
        };
    }

    const currentUser = await getCurrentUser();
    const adminClient = createAdminSupabaseClient();

    if (!adminClient) {
        return {
            ok: false,
            message: "Username editing is unavailable until Supabase is configured.",
        };
    }

    const { error } = await adminClient
        .from("users")
        .update({ username: parsed.data })
        .eq("id", currentUser.id);

    if (error) {
        return {
            ok: false,
            message:
                error.code === "23505"
                    ? "That username is already taken."
                    : error.message || "Could not update username.",
        };
    }

    revalidatePath("/", "layout");

    return {
        ok: true,
        message: "Username updated.",
        username: parsed.data,
    };
}
