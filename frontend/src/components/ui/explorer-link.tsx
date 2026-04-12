import {
    explorerAccountUrl,
    explorerMintUrl,
    explorerProgramUrl,
    explorerTxUrl,
} from "@/lib/solana/explorer";

export type ExplorerLinkType = "tx" | "account" | "mint" | "contract";

const DEFAULT_LABELS: Record<ExplorerLinkType, string> = {
    tx: "View Tx",
    account: "View Account",
    mint: "View Mint",
    contract: "View Contract",
};

function buildUrl(type: ExplorerLinkType, value: string): string {
    switch (type) {
        case "tx":
            return explorerTxUrl(value);
        case "mint":
            return explorerMintUrl(value);
        case "contract":
            return explorerProgramUrl(value);
        case "account":
            return explorerAccountUrl(value);
    }
}

interface ExplorerLinkProps {
    type: ExplorerLinkType;
    /** The raw address, tx signature, or program ID. Renders nothing when null/undefined. */
    value: string | null | undefined;
    /** Override the default label. */
    label?: string;
    className?: string;
}

export function ExplorerLink({ type, value, label, className }: ExplorerLinkProps) {
    if (!value) return null;

    const href = buildUrl(type, value);
    const text = label ?? DEFAULT_LABELS[type];

    return (
        <a
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className={
                className ??
                "inline-flex items-center gap-1 rounded-md border border-cyan-800/50 bg-cyan-950/40 px-2 py-0.5 text-xs text-cyan-400 transition hover:border-cyan-700 hover:bg-cyan-950/70 hover:text-cyan-300"
            }
        >
            {text}
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="h-3 w-3 opacity-70"
                aria-hidden="true"
            >
                <path d="M2 10L10 2M6 2h4v4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        </a>
    );
}

/** Shortened address display (first 4 … last 4 chars) with an explorer link. */
export function ExplorerAddress({
    value,
    type = "account",
}: {
    value: string | null | undefined;
    type?: ExplorerLinkType;
}) {
    if (!value) return <span className="text-slate-500">—</span>;

    const short = value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;

    return (
        <a
            href={buildUrl(type, value)}
            target="_blank"
            rel="noreferrer noopener"
            title={value}
            className="font-mono text-cyan-400 hover:text-cyan-300"
        >
            {short}
        </a>
    );
}
