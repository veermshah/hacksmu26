import Link from "next/link";
import { Wordmark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { AccountControls } from "@/components/session/account-controls";
import { NavLinks } from "./nav-links";

export function TopBar() {
    return (
        <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
            <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
                <Link href="/" className="rounded-lg" aria-label="HackOdds home">
                    <Wordmark />
                </Link>
                <nav aria-label="Main" className="ml-4 hidden md:block">
                    <NavLinks />
                </nav>
                <div className="ml-auto flex items-center gap-1.5">
                    <ThemeToggle className="hidden md:inline-flex" />
                    <AccountControls />
                </div>
            </div>
        </header>
    );
}
