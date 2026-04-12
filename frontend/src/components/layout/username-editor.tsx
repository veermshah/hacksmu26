"use client";

import { FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { updateUsernameAction } from "@/actions/user-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shortWallet } from "@/lib/utils";

interface UsernameEditorProps {
    username: string;
    walletAddress: string;
}

export function UsernameEditor({
    username,
    walletAddress,
}: UsernameEditorProps) {
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement>(null);
    const [draft, setDraft] = useState(username);
    const [isEditing, setIsEditing] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [isPending, startTransition] = useTransition();

    useEffect(() => {
        setDraft(username);
    }, [username]);

    useEffect(() => {
        if (!isEditing) {
            return;
        }

        inputRef.current?.focus();
        inputRef.current?.select();
    }, [isEditing]);

    const openEditor = () => {
        setMessage(null);
        setIsEditing(true);
    };

    const closeEditor = () => {
        setDraft(username);
        setMessage(null);
        setIsEditing(false);
    };

    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const formData = new FormData();
        formData.set("username", draft);

        startTransition(async () => {
            const result = await updateUsernameAction(formData);
            setMessage(result.message);

            if (result.ok) {
                setIsEditing(false);
                router.refresh();
            }
        });
    };

    if (isEditing) {
        return (
            <form
                onSubmit={onSubmit}
                className="flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-slate-900/90 px-2 py-2"
            >
                <Input
                    ref={inputRef}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Escape") {
                            closeEditor();
                        }
                    }}
                    maxLength={24}
                    aria-label="Edit username"
                    className="h-9 min-w-0 sm:w-44"
                />
                <Button
                    type="submit"
                    size="sm"
                    disabled={isPending}
                >
                    {isPending ? "Saving..." : "Save"}
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isPending}
                    onClick={closeEditor}
                >
                    Cancel
                </Button>
                {message ? (
                    <span className="hidden text-xs text-slate-300 lg:inline">
                        {message}
                    </span>
                ) : null}
            </form>
        );
    }

    return (
        <div className="flex items-center gap-2">
            <button
                type="button"
                onClick={openEditor}
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-left text-sm transition hover:border-cyan-500/40 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                aria-label={`Edit username ${username}`}
            >
                <span className="font-semibold text-slate-100">{username}</span>
                <Pencil className="size-3.5 text-cyan-300" />
                <span className="text-slate-500">|</span>
                <span className="font-mono text-slate-300">
                    {shortWallet(walletAddress)}
                </span>
            </button>
            {message ? (
                <span className="hidden text-xs text-emerald-300 lg:inline">
                    {message}
                </span>
            ) : null}
        </div>
    );
}
