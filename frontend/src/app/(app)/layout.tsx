import { TopBar } from "@/components/layout/top-bar";
import { TabBar } from "@/components/layout/nav-links";
import { SiteFooter } from "@/components/layout/site-footer";
import { SignupGrantPrompt } from "@/components/session/signup-grant-prompt";

export default function AppLayout({ children }: { children: React.ReactNode }) {
    return (
        <>
            <a
                href="#main"
                className="sr-only z-50 rounded-xl bg-accent px-4 py-2 font-semibold text-accent-fg focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
            >
                Skip to content
            </a>
            <TopBar />
            <main id="main" className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 md:pb-12">
                <SignupGrantPrompt />
                {children}
            </main>
            <div className="pb-20 md:pb-0">
                <SiteFooter />
            </div>
            <TabBar />
        </>
    );
}
