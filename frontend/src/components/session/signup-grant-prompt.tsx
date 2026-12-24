"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CircleAlert, Coins, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useAppSession } from "./use-app-session";

/**
 * Pays the signup grant on the first signed-in visit of an unregistered wallet outside
 * onboarding (top-bar "Play as guest", a returning player on a new wallet, an invite
 * opened while signed in). Guest wallets sign silently, so their claim starts on its own
 * when the server sponsors it; other wallets get a one-tap prompt instead of a surprise
 * wallet popup. Onboarding runs its own claim with a full-screen progress step.
 */
export function SignupGrantPrompt() {
    const session = useAppSession();
    const pathname = usePathname();
    const router = useRouter();
    const { toast } = useToast();
    const [error, setError] = useState<string | null>(null);
    const autoTried = useRef(new Set<string>());

    const { claimSignupGrant, wallet, isGuest } = session;
    const status = session.signupGrant.status;
    const eligible = session.status === "authenticated" && Boolean(wallet) && !pathname?.startsWith("/onboarding");

    const claim = useCallback(
        (background: boolean) =>
            claimSignupGrant({ background }).then(
                (result) => {
                    if (result.status === "not-sponsored") return;
                    router.refresh();
                    if (result.status === "registered") {
                        toast({
                            tone: "success",
                            title: "Free signup credits added",
                            description: "They’re in your balance. Credits are play money only.",
                        });
                    }
                },
                (e: unknown) => setError(e instanceof Error ? e.message : "Please try again."),
            ),
        [claimSignupGrant, router, toast],
    );

    useEffect(() => {
        if (!eligible || !wallet || !isGuest || status !== "unregistered") return;
        if (autoTried.current.has(wallet)) return;
        autoTried.current.add(wallet);
        void claim(true);
    }, [eligible, wallet, isGuest, status, claim]);

    if (!eligible || status === "registered" || status === "unknown") return null;

    if (status === "registering") {
        return (
            <Banner icon={<LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />} live>
                Adding your free signup credits…
            </Banner>
        );
    }

    const failed = status === "error" || error !== null;
    return (
        <Banner
            icon={failed ? <CircleAlert className="size-5 text-no" aria-hidden /> : <Coins className="size-5" aria-hidden />}
            action={
                <Button
                    size="sm"
                    onClick={() => {
                        setError(null);
                        void claim(false);
                    }}
                >
                    {failed ? "Try again" : "Claim credits"}
                </Button>
            }
        >
            {failed ? (
                <>
                    Your free signup credits didn’t land yet. <span className="text-muted">{session.signupGrant.error ?? error}</span>
                </>
            ) : (
                "Your free signup credits are waiting. Claim them to start predicting."
            )}
        </Banner>
    );
}

function Banner({
    icon,
    action,
    live,
    children,
}: {
    icon: React.ReactNode;
    action?: React.ReactNode;
    live?: boolean;
    children: React.ReactNode;
}) {
    return (
        <div
            role={live ? "status" : undefined}
            aria-live="polite"
            data-testid="signup-grant-prompt"
            className="mb-6 flex items-center gap-3 rounded-card border border-accent-ink/30 bg-accent-soft px-4 py-3 text-sm"
        >
            <span className="shrink-0 text-accent-ink">{icon}</span>
            <p className="min-w-0 flex-1 font-medium">{children}</p>
            {action}
        </div>
    );
}
