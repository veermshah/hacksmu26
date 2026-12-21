"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "success" | "error" | "info";

export interface ToastInput {
    title: string;
    description?: string;
    tone?: ToastTone;
    action?: { label: string; href: string };
    durationMs?: number;
}

interface ToastItem extends ToastInput {
    id: number;
}

const ToastContext = createContext<{ toast: (input: ToastInput) => void } | null>(null);

export function useToast() {
    const ctx = useContext(ToastContext);
    if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
    return ctx;
}

const ICONS = { success: CheckCircle2, error: XCircle, info: Info } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
    const [items, setItems] = useState<ToastItem[]>([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number) => {
        setItems((current) => current.filter((item) => item.id !== id));
    }, []);

    const toast = useCallback(
        (input: ToastInput) => {
            const id = nextId.current++;
            setItems((current) => [...current.slice(-2), { ...input, id }]);
            const duration = input.durationMs ?? (input.tone === "error" ? 8000 : 5000);
            window.setTimeout(() => dismiss(id), duration);
        },
        [dismiss],
    );

    const value = useMemo(() => ({ toast }), [toast]);

    return (
        <ToastContext.Provider value={value}>
            {children}
            <div
                aria-live="polite"
                aria-atomic="false"
                className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:top-auto sm:bottom-4 sm:items-end"
            >
                {items.map((item) => {
                    const tone = item.tone ?? "info";
                    const Icon = ICONS[tone];
                    return (
                        <div
                            key={item.id}
                            role={tone === "error" ? "alert" : "status"}
                            className="pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 rounded-2xl border border-line-strong bg-surface p-4 shadow-card"
                        >
                            <Icon
                                aria-hidden
                                className={cn(
                                    "mt-0.5 size-5 shrink-0",
                                    tone === "success" && "text-yes",
                                    tone === "error" && "text-no",
                                    tone === "info" && "text-info",
                                )}
                            />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold">{item.title}</p>
                                {item.description ? (
                                    <p className="mt-0.5 text-sm text-muted">{item.description}</p>
                                ) : null}
                                {item.action ? (
                                    <Link
                                        href={item.action.href}
                                        className="mt-2 inline-block text-sm font-semibold text-accent-ink underline-offset-4 hover:underline"
                                    >
                                        {item.action.label}
                                    </Link>
                                ) : null}
                            </div>
                            <button
                                type="button"
                                onClick={() => dismiss(item.id)}
                                className="-m-1 rounded-lg p-1 text-faint hover:text-fg"
                                aria-label="Dismiss notification"
                            >
                                <X className="size-4" aria-hidden />
                            </button>
                        </div>
                    );
                })}
            </div>
        </ToastContext.Provider>
    );
}
