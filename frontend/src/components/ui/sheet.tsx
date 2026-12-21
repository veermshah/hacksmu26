"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bottom sheet on mobile, centered dialog on larger screens.
 * Built on <dialog> so focus trapping, Escape and inert background come from the browser.
 */
export function Sheet({
    open,
    onClose,
    title,
    children,
    className,
}: {
    open: boolean;
    onClose: () => void;
    title: string;
    children: ReactNode;
    className?: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            aria-label={title}
            onClose={onClose}
            onClick={(event) => {
                // Clicking the backdrop (the dialog element itself) closes the sheet.
                if (event.target === ref.current) onClose();
            }}
            className={cn(
                "m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-line-strong bg-surface p-0 text-fg shadow-card",
                "sm:m-auto sm:max-w-md sm:rounded-3xl",
                "open:animate-rise",
                className,
            )}
        >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-3">
                <span aria-hidden className="absolute left-1/2 top-1.5 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong sm:hidden" />
                <h2 className="pt-1 text-base font-semibold">{title}</h2>
                <button
                    type="button"
                    onClick={onClose}
                    className="-mr-2 grid size-10 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-fg"
                    aria-label="Close"
                >
                    <X className="size-5" aria-hidden />
                </button>
            </div>
            <div className="pb-safe px-5 pt-4 pb-5">{children}</div>
        </dialog>
    );
}
