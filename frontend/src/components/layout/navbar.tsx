import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { WalletConnectButton } from "@/components/wallet/wallet-connect-button";

export function Navbar() {
    return (
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
            <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3">
                <Link
                    href="/"
                    className="text-lg font-bold tracking-tight text-cyan-300"
                >
                    {APP_NAME}
                </Link>
                <WalletConnectButton />
            </div>
        </header>
    );
}
