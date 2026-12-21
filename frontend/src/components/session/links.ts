/** Where "Sign in" goes: onboarding, then back to `next`. */
export function signInHref(next: string | null | undefined) {
    return next && next !== "/" && next.startsWith("/") ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
}
