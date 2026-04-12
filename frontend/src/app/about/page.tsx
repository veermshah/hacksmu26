import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ExplorerLink } from "@/components/ui/explorer-link";
import { APP_NAME, DISCLAIMER_TEXT } from "@/lib/constants";

const PROGRAM_ID = process.env.NEXT_PUBLIC_HACKODDS_PROGRAM_ID ?? null;
const SHC_MINT = process.env.NEXT_PUBLIC_SHC_MINT ?? null;
const NETWORK = process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet";

export default function AboutPage() {
    return (
        <div className="mx-auto max-w-2xl space-y-6">
            <Card>
                <CardTitle>About {APP_NAME}</CardTitle>
                <CardDescription className="mt-2">
                    {APP_NAME} is a free-to-play hackathon prediction market
                    built on Solana. All market logic runs on-chain — the
                    database is just a read cache.
                </CardDescription>
            </Card>

            <Card>
                <CardTitle>How It Works</CardTitle>
                <div className="mt-4 space-y-4 text-sm text-slate-300">
                    <Step n={1} title="Browse & trade markets">
                        Pick a hackathon outcome, buy shares with SHC credits,
                        and watch prices shift as others trade.
                    </Step>
                    <Step n={2} title="Powered by a Solana program">
                        Every trade, market open, close, and resolution is
                        recorded as a transaction on Solana {NETWORK}. The
                        HackOdds Anchor program enforces all rules — no trust
                        required.
                    </Step>
                    <Step n={3} title="SHC is your devnet token">
                        SolHackCoin (SHC) is a SPL token minted on devnet
                        exclusively for this app. New wallets automatically get
                        a 5 SHC starter balance the first time they connect. It
                        has no monetary value and cannot be bridged or
                        transferred off-platform.
                    </Step>
                    <Step n={4} title="Verify anything on Solana Explorer">
                        Every transaction signature shown in the app links
                        directly to Solana Explorer so you can inspect the
                        on-chain data yourself. Click any &ldquo;View Tx&rdquo;
                        badge to verify.
                    </Step>
                </div>
            </Card>

            <Card>
                <CardTitle>On-Chain Contract</CardTitle>
                <CardDescription className="mt-1">
                    Solana {NETWORK} — all links open in Solana Explorer.
                </CardDescription>

                <div className="mt-4 space-y-3">
                    <InfraRow
                        label="HackOdds Program"
                        description="The Anchor smart contract that powers market logic."
                        value={PROGRAM_ID}
                        explorerType="contract"
                        explorerLabel="View Contract"
                    />
                    <InfraRow
                        label="SHC Mint"
                        description="The SPL token mint for SolHackCoin (SHC)."
                        value={SHC_MINT}
                        explorerType="mint"
                        explorerLabel="View Mint"
                    />
                </div>
            </Card>

            <Card>
                <CardTitle>Disclaimer</CardTitle>
                <p className="mt-2 text-sm text-slate-400">{DISCLAIMER_TEXT}</p>
            </Card>
        </div>
    );
}

function Step({
    n,
    title,
    children,
}: {
    n: number;
    title: string;
    children: React.ReactNode;
}) {
    return (
        <div className="flex gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-900/60 text-xs font-bold text-cyan-300">
                {n}
            </span>
            <div>
                <p className="font-medium text-slate-100">{title}</p>
                <p className="mt-0.5 text-slate-400">{children}</p>
            </div>
        </div>
    );
}

function InfraRow({
    label,
    description,
    value,
    explorerType,
    explorerLabel,
}: {
    label: string;
    description: string;
    value: string | null;
    explorerType: "contract" | "mint" | "tx" | "account";
    explorerLabel: string;
}) {
    return (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-3">
            <div className="min-w-0">
                <p className="text-sm font-medium text-slate-200">{label}</p>
                <p className="text-xs text-slate-400">{description}</p>
                {value ? (
                    <p className="mt-1 truncate font-mono text-xs text-slate-500">
                        {value}
                    </p>
                ) : (
                    <p className="mt-1 text-xs text-slate-600">not configured</p>
                )}
            </div>
            <ExplorerLink
                type={explorerType}
                value={value}
                label={explorerLabel}
            />
        </div>
    );
}
