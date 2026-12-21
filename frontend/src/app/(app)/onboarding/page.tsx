import type { Metadata } from "next";
import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

export const metadata: Metadata = { title: "Get started" };

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

/** Only same-site relative paths are allowed as a post-sign-in destination. */
function safeNext(value: string | string[] | undefined): string {
    const raw = Array.isArray(value) ? value[0] : value;
    if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/onboarding")) return "/events";
    return raw;
}

export default async function OnboardingPage({ searchParams }: { searchParams: Search }) {
    const next = safeNext((await searchParams).next);
    return (
        <div className="mx-auto max-w-md py-6 sm:py-12">
            <div className="rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
                <OnboardingFlow next={next} />
            </div>
        </div>
    );
}
