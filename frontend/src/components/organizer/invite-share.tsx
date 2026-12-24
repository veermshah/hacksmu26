"use client";

import { useSyncExternalStore } from "react";
import { CopyButton } from "@/components/ui/copy-button";

const noop = () => () => {};

export function useOrigin() {
    return useSyncExternalStore(noop, () => window.location.origin, () => "");
}

export function inviteShareText(eventName: string, link: string, code: string) {
    return `Join ${eventName} on HackOdds: predict what happens at the event with free credits. ${link} (invite code: ${code})`;
}

/** Invite link + code with copy buttons and ready-to-paste share text (for Discord, Slack or slides). */
export function InviteShare({ eventName, inviteCode }: { eventName: string; inviteCode: string }) {
    const origin = useOrigin();
    const link = `${origin}/join/${encodeURIComponent(inviteCode)}`;
    const text = inviteShareText(eventName, link, inviteCode);

    return (
        <div className="space-y-3 rounded-2xl bg-surface-2 p-4">
            <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-faint">Invite code</p>
                    <p className="font-mono text-xl font-bold tracking-widest">{inviteCode}</p>
                </div>
                <CopyButton value={inviteCode} label="Copy code" />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                <p className="min-w-0 truncate font-mono text-sm text-muted" title={link} data-testid="invite-link">
                    {link.replace(/^https?:\/\//, "")}
                </p>
                <CopyButton value={link} label="Copy link" />
            </div>
            <div className="border-t border-line pt-3">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-faint">Share text</p>
                <p className="rounded-xl bg-surface p-3 text-sm text-muted">{text}</p>
                <CopyButton value={text} label="Copy share text" className="mt-2" />
            </div>
        </div>
    );
}
