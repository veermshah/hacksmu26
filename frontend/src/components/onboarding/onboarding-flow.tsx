"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    ArrowLeft,
    ArrowRight,
    CircleAlert,
    Coins,
    Gavel,
    LineChart,
    LoaderCircle,
    Mail,
    Sparkles,
    UserRound,
    Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { LogoMark } from "@/components/ui/logo";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { formatCredits } from "@/components/ui/format";
import { useAppSession } from "@/components/session/use-app-session";
import { cn } from "@/lib/utils";

const ONBOARDED_KEY = "hackodds-onboarded";
/** Only for the pre-sign-in pitch; the grant screen shows the real on-chain balance. */
const DEFAULT_GRANT = 1_000;

const STEPS = [
    {
        icon: LineChart,
        title: "Odds are prices",
        body: "Every outcome trades between 0 and 1 credit. A price of 0.62 means the crowd gives it a 62% chance.",
        visual: (
            <div className="space-y-2">
                {[
                    { label: "Yes", pct: 62, color: "var(--yes)" },
                    { label: "No", pct: 38, color: "var(--no)" },
                ].map((row) => (
                    <div key={row.label} className="relative h-11 overflow-hidden rounded-xl bg-surface-2">
                        <div className="absolute inset-y-0 left-0 opacity-30" style={{ width: `${row.pct}%`, background: row.color }} />
                        <div className="relative flex h-full items-center justify-between px-4 text-sm font-semibold">
                            <span>{row.label}</span>
                            <span className="tabular">{row.pct}%</span>
                        </div>
                    </div>
                ))}
            </div>
        ),
    },
    {
        icon: Sparkles,
        title: "Buy what you believe",
        body: "Spend credits on the outcome you think will happen. Buying pushes its price up, so early, confident calls pay the most.",
        visual: (
            <div className="rounded-xl bg-surface-2 p-4 text-sm">
                <div className="flex justify-between">
                    <span className="text-muted">Spend</span>
                    <span className="tabular font-semibold">50 credits</span>
                </div>
                <div className="mt-2 flex justify-between">
                    <span className="text-muted">You get</span>
                    <span className="tabular font-semibold">≈ 78 Yes shares</span>
                </div>
                <div className="mt-2 flex justify-between">
                    <span className="text-muted">If Yes wins</span>
                    <span className="tabular font-semibold text-yes">78 credits</span>
                </div>
            </div>
        ),
    },
    {
        icon: Gavel,
        title: "Win when it resolves",
        body: "The organizer posts the result from a public source. Each winning share pays exactly 1 credit, settled on Solana so anyone can check.",
        visual: (
            <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-4 text-sm">
                <Gavel className="size-5 text-accent-ink" aria-hidden />
                <span>
                    <span className="font-semibold">Yes</span> <span className="text-muted">won · 78 credits claimed</span>
                </span>
            </div>
        ),
    },
] as const;

type Stage = "signin" | 0 | 1 | 2 | "grant";
type Method = "email" | "wallet" | "guest";

function readOnboarded() {
    try {
        return localStorage.getItem(ONBOARDED_KEY) === "1";
    } catch {
        return false;
    }
}

export function OnboardingFlow({ next }: { next: string }) {
    const session = useAppSession();
    const router = useRouter();
    const { toast } = useToast();
    const [stage, setStage] = useState<Stage>("signin");
    const [signingIn, setSigningIn] = useState<Method | null>(null);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const firstRender = useRef(true);

    // Once signed in: returning players go straight back, new players see how it works.
    // (A returning player whose wallet isn't registered gets the app-wide grant prompt.)
    useEffect(() => {
        if (stage !== "signin" || session.status !== "authenticated") return;
        if (readOnboarded()) router.replace(next);
        else setStage(0);
    }, [session.status, stage, next, router]);

    // New players: register the wallet (gasless) while they read how it works, so the
    // signup grant is really in their balance by the time the grant screen shows it.
    const [claimError, setClaimError] = useState<string | null>(null);
    const claimedFor = useRef<string | null>(null);
    const { claimSignupGrant } = session;
    const grantStatus = session.signupGrant.status;
    const runClaim = useCallback(() => {
        claimSignupGrant().catch((error: unknown) => {
            setClaimError(error instanceof Error ? error.message : "Please try again.");
        });
    }, [claimSignupGrant]);
    function retryClaim() {
        setClaimError(null);
        runClaim();
    }
    useEffect(() => {
        if (stage === "signin" || !session.wallet || grantStatus !== "unregistered") return;
        if (claimedFor.current === session.wallet) return;
        claimedFor.current = session.wallet;
        runClaim();
    }, [stage, session.wallet, grantStatus, runClaim]);

    useEffect(() => {
        if (firstRender.current) {
            firstRender.current = false;
            return;
        }
        headingRef.current?.focus();
    }, [stage]);

    async function signIn(method: Method) {
        setSigningIn(method);
        try {
            await session.signIn({ method });
        } catch (error) {
            toast({
                tone: "error",
                title: "Sign-in didn’t finish",
                description: error instanceof Error ? error.message : "Please try again.",
            });
        } finally {
            setSigningIn(null);
        }
    }

    function finish() {
        try {
            localStorage.setItem(ONBOARDED_KEY, "1");
        } catch {
            // Not fatal: the walkthrough just shows again next time.
        }
        router.replace(next);
    }

    if (stage === "signin") {
        if (session.status === "loading" || session.status === "authenticated") {
            return (
                <div className="space-y-3" role="status" aria-label="Checking your sign-in">
                    <Skeleton className="h-8 w-2/3" />
                    <Skeleton className="h-12 w-full rounded-xl" />
                </div>
            );
        }
        return (
            <div>
                <LogoMark className="mb-6 size-12" />
                <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-bold tracking-tight focus:outline-none">
                    Join the game
                </h1>
                <p className="mt-2 text-muted">
                    Sign in to get {formatCredits(DEFAULT_GRANT)} free credits and start calling what happens at your event.
                </p>
                <div className="mt-8 space-y-3">
                    {session.privyEnabled ? (
                        <Button
                            block
                            size="lg"
                            onClick={() => signIn("email")}
                            loading={signingIn === "email"}
                            disabled={signingIn !== null}
                        >
                            <Mail aria-hidden />
                            Continue with email, Google or GitHub
                        </Button>
                    ) : null}
                    <Button
                        block
                        size="lg"
                        variant={session.privyEnabled ? "secondary" : "primary"}
                        onClick={() => signIn("wallet")}
                        loading={signingIn === "wallet"}
                        disabled={signingIn !== null}
                    >
                        <Wallet aria-hidden />
                        Connect a Solana wallet
                    </Button>
                </div>
                {session.guestEnabled ? (
                    <div className="mt-6">
                        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-faint" aria-hidden>
                            <span className="h-px flex-1 bg-line" />
                            or
                            <span className="h-px flex-1 bg-line" />
                        </div>
                        <Button
                            block
                            size="lg"
                            variant="outline"
                            className="mt-4"
                            onClick={() => signIn("guest")}
                            loading={signingIn === "guest"}
                            disabled={signingIn !== null}
                            aria-describedby="guest-wallet-note"
                        >
                            <UserRound aria-hidden />
                            Play as guest
                        </Button>
                        <p id="guest-wallet-note" className="mt-2 text-center text-xs text-muted">
                            <span className="font-medium text-fg">Guest wallet (this browser only).</span> Clearing your
                            browser data deletes it and its credits. You can export the key from your profile.
                        </p>
                    </div>
                ) : null}
                <p className="mt-8 text-center text-xs text-faint">
                    By continuing you agree to the{" "}
                    <Link href="/terms" className="underline underline-offset-2 hover:text-fg">
                        Terms
                    </Link>{" "}
                    and{" "}
                    <Link href="/privacy" className="underline underline-offset-2 hover:text-fg">
                        Privacy notice
                    </Link>
                    .
                </p>
            </div>
        );
    }

    if (stage === "grant") {
        const failed = session.signupGrant.status === "error" || claimError !== null;
        const ready = session.signupGrant.status === "registered" && session.balance !== null;
        if (failed) {
            return (
                <div className="text-center">
                    <span className="mx-auto mb-6 grid size-20 place-items-center rounded-3xl bg-no-soft text-no">
                        <CircleAlert className="size-10" aria-hidden />
                    </span>
                    <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-bold tracking-tight focus:outline-none">
                        Your free credits didn’t land yet
                    </h1>
                    <p className="mx-auto mt-2 max-w-sm text-muted" role="alert">
                        {session.signupGrant.error ?? claimError}
                    </p>
                    <Button block size="lg" className="mt-8" onClick={retryClaim}>
                        Try again
                    </Button>
                    <Button block size="lg" variant="secondary" className="mt-3" onClick={finish}>
                        Continue for now
                    </Button>
                    <p className="mx-auto mt-3 max-w-sm text-xs text-muted">
                        If you continue, the grant is added with your first trade.
                    </p>
                </div>
            );
        }
        if (!ready) {
            return (
                <div className="text-center" role="status" aria-live="polite">
                    <span className="mx-auto mb-6 grid size-20 place-items-center rounded-3xl bg-accent-soft text-accent-ink">
                        <LoaderCircle className="size-10 animate-spin motion-reduce:animate-none" aria-hidden />
                    </span>
                    <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-bold tracking-tight focus:outline-none">
                        Adding your free credits…
                    </h1>
                    <p className="mx-auto mt-2 max-w-sm text-muted">
                        Setting up your account on Solana devnet. This takes a few seconds and costs you nothing.
                    </p>
                </div>
            );
        }
        return (
            <div className="text-center">
                <span className="mx-auto mb-6 grid size-20 place-items-center rounded-3xl bg-accent text-accent-fg animate-rise">
                    <Coins className="size-10" aria-hidden />
                </span>
                <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-bold tracking-tight focus:outline-none">
                    <span className="tabular">{formatCredits(session.balance ?? 0)}</span> credits are yours
                </h1>
                <p className="mx-auto mt-2 max-w-sm text-muted">
                    {claimedFor.current === session.wallet
                        ? "Your one-time signup grant is in your balance."
                        : "That’s your balance: this wallet already got its signup grant."}{" "}
                    Credits are play money: they can’t be bought, sold, transferred or cashed out.
                </p>
                <Button block size="lg" className="mt-8" onClick={finish}>
                    Start predicting
                    <ArrowRight aria-hidden />
                </Button>
            </div>
        );
    }

    const step = STEPS[stage];
    const Icon = step.icon;
    return (
        <div>
            <div className="mb-8 flex items-center justify-between">
                <p className="text-sm font-medium text-muted" aria-live="polite">
                    How it works · {stage + 1} of {STEPS.length}
                </p>
                <button type="button" onClick={() => setStage("grant")} className="rounded-lg px-2 py-1 text-sm font-medium text-muted hover:text-fg">
                    Skip
                </button>
            </div>
            <span className="mb-5 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent-ink">
                <Icon className="size-6" aria-hidden />
            </span>
            <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl font-bold tracking-tight focus:outline-none">
                {step.title}
            </h1>
            <p className="mt-2 text-muted">{step.body}</p>
            <div className="mt-6" aria-hidden>
                {step.visual}
            </div>
            <div className="mt-8 flex items-center gap-3">
                {stage > 0 ? (
                    <Button variant="secondary" size="lg" onClick={() => setStage((stage - 1) as Stage)} aria-label="Back">
                        <ArrowLeft aria-hidden />
                    </Button>
                ) : null}
                <Button block size="lg" onClick={() => setStage(stage === 2 ? "grant" : ((stage + 1) as Stage))}>
                    {stage === 2 ? "Got it" : "Next"}
                    <ArrowRight aria-hidden />
                </Button>
            </div>
            <ol className="mt-6 flex justify-center gap-2" aria-hidden>
                {STEPS.map((s, i) => (
                    <li key={s.title} className={cn("h-1.5 rounded-full transition-all", i === stage ? "w-6 bg-accent" : "w-1.5 bg-line-strong")} />
                ))}
            </ol>
        </div>
    );
}
