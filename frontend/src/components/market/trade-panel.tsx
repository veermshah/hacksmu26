"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Info, Lock } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatCredits, formatPercent, formatPrice, formatShares, isTradingOpen } from "@/components/ui/format";
import { outcomeColor } from "@/components/ui/outcome-color";
import { signInHref } from "@/components/session/links";
import { useAppSession } from "@/components/session/use-app-session";
import { cn } from "@/lib/utils";
import { useTradeState } from "./trade-context";
import { SLIPPAGE, errorMessage, useTradeAdapter, type TradeQuote } from "./use-trade-adapter";

const BUY_CHIPS = [10, 50, 100];

export function TradePanel({ onDone, className, id }: { onDone?: () => void; className?: string; id?: string }) {
    const { market, holdings, outcome, side, setSide, select } = useTradeState();
    const trade = useTradeAdapter(market);
    const session = useAppSession();
    const router = useRouter();
    const { toast } = useToast();
    const inputId = useId();
    const [amount, setAmount] = useState("");
    const [quote, setQuote] = useState<TradeQuote | null>(null);
    const [quoting, setQuoting] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const selected = market.outcomes.find((o) => o.index === outcome) ?? market.outcomes[0];
    const held = holdings.find((h) => h.outcome === outcome)?.shares ?? 0;
    const tradable = isTradingOpen(market);
    const value = Number(amount);
    const balance = session.balance;

    // Live quote, debounced. Buy input is credits to spend; sell input is shares to sell.
    useEffect(() => {
        let cancelled = false;
        if (!(value > 0)) {
            setQuote(null);
            return;
        }
        setQuoting(true);
        const timer = window.setTimeout(async () => {
            const next =
                side === "buy" ? await trade.quoteBuyForBudget(outcome, value) : await trade.quote("sell", outcome, value);
            if (!cancelled) {
                setQuote(next);
                setQuoting(false);
            }
        }, 150);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [value, side, outcome, trade]);

    const overBalance = side === "buy" && balance !== null && value > balance;
    const overShares = side === "sell" && value > held + 1e-9;
    const validationError = overBalance
        ? "That’s more than your balance."
        : overShares
          ? `You hold ${formatShares(held)} shares.`
          : null;

    async function submit() {
        if (!quote || validationError) return;
        setSubmitting(true);
        try {
            if (quote.side === "buy") await trade.buy(quote);
            else await trade.sell(quote);
            toast({
                tone: "success",
                title:
                    quote.side === "buy"
                        ? `Bought ${formatShares(quote.shares)} ${selected.label}`
                        : `Sold ${formatShares(quote.shares)} ${selected.label}`,
                description:
                    quote.side === "buy"
                        ? `Paid ${formatCredits(quote.amount)} credits. Pays ${formatCredits(quote.maxPayout)} if ${selected.label} wins.`
                        : `Received ${formatCredits(quote.amount)} credits.`,
                action: { label: "View portfolio", href: "/portfolio" },
            });
            setAmount("");
            setQuote(null);
            onDone?.();
            router.refresh();
        } catch (error) {
            toast({ tone: "error", title: "Trade didn’t go through", description: errorMessage(error) ?? undefined });
        } finally {
            setSubmitting(false);
        }
    }

    if (!tradable) {
        return (
            <div id={id} className={cn("rounded-card border border-line bg-surface p-5", className)}>
                <p className="flex items-center gap-2 font-semibold">
                    <Lock className="size-4 text-muted" aria-hidden />
                    Trading closed
                </p>
                <p className="mt-1 text-sm text-muted">
                    {market.status === "resolved"
                        ? "This market has been resolved."
                        : "This market stopped trading and is waiting for the organizer to post the result."}
                </p>
            </div>
        );
    }

    const color = outcomeColor(selected.index, selected.label);
    const payoutGain = quote ? quote.maxPayout - quote.amount : 0;

    return (
        <div id={id} className={cn("rounded-card border border-line bg-surface p-5 shadow-card", className)}>
            <div role="group" aria-label="Order side" className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
                {(["buy", "sell"] as const).map((s) => (
                    <button
                        key={s}
                        type="button"
                        aria-pressed={side === s}
                        onClick={() => {
                            setSide(s);
                            setAmount("");
                        }}
                        className={cn(
                            "h-9 rounded-lg text-sm font-semibold capitalize transition-colors",
                            side === s ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg",
                        )}
                    >
                        {s}
                    </button>
                ))}
            </div>

            <fieldset className="mb-4">
                <legend className="mb-2 text-sm font-medium text-muted">Outcome</legend>
                <div className={cn("grid gap-2", market.outcomes.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
                    {market.outcomes.map((o) => {
                        const active = o.index === outcome;
                        const c = outcomeColor(o.index, o.label);
                        return (
                            <button
                                key={o.index}
                                type="button"
                                aria-pressed={active}
                                onClick={() => select(o.index)}
                                className={cn(
                                    "flex h-12 items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold transition-colors",
                                    active ? "border-transparent text-bg" : "border-line bg-surface-2 text-fg hover:border-line-strong",
                                )}
                                style={active ? { background: c } : undefined}
                            >
                                <span className="truncate">{o.label}</span>
                                <span className="tabular">{formatPercent(o.price)}</span>
                            </button>
                        );
                    })}
                </div>
            </fieldset>

            <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                    <label htmlFor={inputId} className="text-sm font-medium text-muted">
                        {side === "buy" ? "Amount (credits)" : "Shares to sell"}
                    </label>
                    <span className="tabular text-xs text-faint">
                        {side === "buy"
                            ? balance !== null
                                ? `Balance ${formatCredits(balance)}`
                                : null
                            : `You hold ${formatShares(held)}`}
                    </span>
                </div>
                <input
                    id={inputId}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1"))}
                    aria-invalid={validationError ? true : undefined}
                    aria-describedby={`${inputId}-quote`}
                    className="tabular h-14 w-full rounded-xl border border-line-strong bg-surface-2 px-4 font-display text-2xl font-bold text-fg placeholder:text-faint focus-visible:border-accent-ink focus-visible:outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                    {side === "buy"
                        ? BUY_CHIPS.map((chip) => (
                              <Chip key={chip} onClick={() => setAmount(String((Number(amount) || 0) + chip))}>
                                  +{chip}
                              </Chip>
                          ))
                        : [0.25, 0.5].map((f) => (
                              <Chip key={f} disabled={held <= 0} onClick={() => setAmount(String(Math.floor(held * f * 100) / 100))}>
                                  {f * 100}%
                              </Chip>
                          ))}
                    <Chip
                        disabled={side === "buy" ? !balance : held <= 0}
                        onClick={() =>
                            setAmount(String(side === "buy" ? Math.floor((balance ?? 0) * 100) / 100 : Math.floor(held * 100) / 100))
                        }
                    >
                        Max
                    </Chip>
                </div>
                {validationError ? (
                    <p className="text-sm text-no" role="alert">
                        {validationError}
                    </p>
                ) : null}
            </div>

            <dl
                id={`${inputId}-quote`}
                aria-live="polite"
                className={cn("mt-4 space-y-2 rounded-xl bg-surface-2 p-4 text-sm", quoting && "opacity-70")}
            >
                <QuoteRow label={side === "buy" ? "Shares you get" : "Credits you get"}>
                    {quote ? (side === "buy" ? formatShares(quote.shares) : formatCredits(quote.amount)) : "–"}
                </QuoteRow>
                <QuoteRow label="Avg price per share">{quote ? formatPrice(quote.avgPrice) : formatPrice(selected.price)}</QuoteRow>
                <QuoteRow label="New odds">
                    {quote && Number.isFinite(quote.newPrice) ? (
                        <span className="inline-flex items-center gap-1">
                            {formatPercent(selected.price)}
                            <ArrowRight className="size-3.5 text-faint" aria-hidden />
                            <span className="sr-only">to</span>
                            <span style={{ color }}>{formatPercent(quote.newPrice)}</span>
                        </span>
                    ) : (
                        formatPercent(selected.price)
                    )}
                </QuoteRow>
                {side === "buy" ? (
                    <QuoteRow label={`Payout if ${selected.label} wins`} strong>
                        {quote ? (
                            <>
                                {formatCredits(quote.maxPayout)}
                                {payoutGain > 0 ? <span className="ml-1 text-yes">(+{formatCredits(payoutGain)})</span> : null}
                            </>
                        ) : (
                            "–"
                        )}
                    </QuoteRow>
                ) : null}
            </dl>

            <p className="mt-3 flex gap-2 text-xs text-muted">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                Prices move as people trade. If the price moves more than {SLIPPAGE * 100}% before your trade lands, it
                won’t go through and nothing is charged.
            </p>

            {session.status === "authenticated" ? (
                <Button
                    block
                    size="lg"
                    className="mt-4"
                    loading={submitting}
                    disabled={!quote || Boolean(validationError) || quoting}
                    onClick={submit}
                >
                    {quote
                        ? side === "buy"
                            ? `Buy ${selected.label} for ${formatCredits(quote.amount)}`
                            : `Sell ${formatShares(quote.shares)} ${selected.label}`
                        : side === "buy"
                          ? "Enter an amount"
                          : held > 0
                            ? "Enter shares to sell"
                            : "No shares to sell"}
                </Button>
            ) : (
                <Link
                    href={signInHref(`/markets/${market.slug}`)}
                    className={buttonVariants({ size: "lg", block: true, className: "mt-4" })}
                >
                    Sign in to trade
                </Link>
            )}
        </div>
    );
}

function Chip({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            className="tabular h-8 rounded-lg border border-line bg-surface-2 px-3 text-xs font-semibold text-muted hover:border-line-strong hover:text-fg disabled:opacity-40"
        >
            {children}
        </button>
    );
}

function QuoteRow({ label, children, strong }: { label: string; children: React.ReactNode; strong?: boolean }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="text-muted">{label}</dt>
            <dd className={cn("tabular text-right", strong ? "font-bold text-fg" : "font-medium")}>{children}</dd>
        </div>
    );
}
