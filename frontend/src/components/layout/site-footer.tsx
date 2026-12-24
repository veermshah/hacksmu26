import Link from "next/link";

export function SiteFooter() {
    return (
        <footer className="mx-auto mt-16 max-w-6xl border-t border-line px-4 py-8 text-sm text-faint sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p>Free to play. Credits have no cash value and can’t be bought, sold or transferred.</p>
                <ul className="flex gap-4">
                    <li>
                        <Link href="/terms" className="hover:text-fg">
                            Terms
                        </Link>
                    </li>
                    <li>
                        <Link href="/privacy" className="hover:text-fg">
                            Privacy
                        </Link>
                    </li>
                    <li>
                        <Link href="/organizer" className="hover:text-fg">
                            For organizers
                        </Link>
                    </li>
                </ul>
            </div>
        </footer>
    );
}
