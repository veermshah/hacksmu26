"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import {
    MarketShareContext,
    ShareMarketCallStartResponse,
    ShareMarketCallStatusResponse,
    ShareMarketCallTranscriptResponse,
    TranscriptSegment,
} from "@/types/share-market-call";
import { isValidE164PhoneNumber } from "@/lib/share-market-call/validation";

type ShareMarketCallCardProps = {
    market: MarketShareContext;
};

const MAX_STATUS_POLLS = 30;
const MAX_TRANSCRIPT_POLLS = 20;
const POLL_INTERVAL_MS = 3500;

function formatMetaTime(input?: string) {
    if (!input) {
        return null;
    }

    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
        return input;
    }

    return parsed.toLocaleString();
}

export function ShareMarketCallCard({ market }: ShareMarketCallCardProps) {
    const [phoneNumber, setPhoneNumber] = useState("");
    const [conversationId, setConversationId] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [statusMessage, setStatusMessage] = useState<string | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [callCompleted, setCallCompleted] = useState(false);
    const [shouldPollStatus, setShouldPollStatus] = useState(false);
    const [shouldPollTranscript, setShouldPollTranscript] = useState(false);
    const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
    const [transcriptText, setTranscriptText] = useState("");
    const [transcriptWaiting, setTranscriptWaiting] = useState(false);
    const [transcriptError, setTranscriptError] = useState<string | null>(null);
    const [expanded, setExpanded] = useState(false);

    const transcriptLines = transcript.length;
    const longTranscript = transcriptLines > 6 || transcriptText.length > 650;

    const cardSummary = useMemo(() => {
        const bits = [
            market.category ? `Category: ${market.category}` : null,
            market.odds ? `Odds: ${market.odds}` : null,
            market.endTime ? `Ends: ${formatMetaTime(market.endTime)}` : null,
        ].filter(Boolean);

        return bits.join(" • ");
    }, [market.category, market.endTime, market.odds]);

    useEffect(() => {
        if (!conversationId || callCompleted || !shouldPollStatus) {
            return;
        }

        let cancelled = false;
        let pollCount = 0;

        const poll = async () => {
            pollCount += 1;

            try {
                const response = await fetch(
                    `/api/share-market-call-status?conversationId=${encodeURIComponent(conversationId)}`,
                    { method: "GET" },
                );
                const payload =
                    (await response.json()) as ShareMarketCallStatusResponse;

                if (cancelled) {
                    return;
                }

                if (!response.ok || !payload.success) {
                    setErrorMessage(payload.message ?? "Unable to get call status yet.");
                    setShouldPollStatus(false);
                    return;
                }

                setStatusMessage(payload.message ?? `Call status: ${payload.status}`);

                if (payload.completed) {
                    setCallCompleted(true);
                    setShouldPollStatus(false);
                    setShouldPollTranscript(true);
                    setStatusMessage("Call completed. Fetching transcript...");
                } else if (pollCount >= MAX_STATUS_POLLS) {
                    setErrorMessage(
                        "Call is taking longer than expected. You can try again shortly.",
                    );
                    setShouldPollStatus(false);
                }
            } catch {
                if (!cancelled) {
                    setErrorMessage("Network issue while checking call status.");
                    setShouldPollStatus(false);
                }
            }
        };

        poll();
        const timer = setInterval(poll, POLL_INTERVAL_MS);

        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [callCompleted, conversationId, shouldPollStatus]);

    useEffect(() => {
        if (!conversationId || !callCompleted || !shouldPollTranscript) {
            return;
        }

        let cancelled = false;
        let pollCount = 0;

        const pollTranscript = async () => {
            pollCount += 1;
            setTranscriptWaiting(true);
            setTranscriptError(null);

            try {
                const response = await fetch(
                    `/api/share-market-call-transcript?conversationId=${encodeURIComponent(conversationId)}`,
                    { method: "GET" },
                );

                const payload =
                    (await response.json()) as ShareMarketCallTranscriptResponse;

                if (cancelled) {
                    return;
                }

                if (!response.ok || !payload.success) {
                    setTranscriptError(
                        payload.message ?? "Unable to load transcript right now.",
                    );
                    setTranscriptWaiting(false);
                    setShouldPollTranscript(false);
                    return;
                }

                if (payload.ready) {
                    setTranscript(payload.transcript);
                    setTranscriptText(payload.transcriptText);
                    setTranscriptWaiting(false);
                    setShouldPollTranscript(false);
                    setStatusMessage("Transcript ready.");
                    return;
                }

                if (pollCount >= MAX_TRANSCRIPT_POLLS) {
                    setTranscriptWaiting(false);
                    setTranscriptError(
                        "Transcript is not available yet. Please check again in a bit.",
                    );
                    setShouldPollTranscript(false);
                }
            } catch {
                if (!cancelled) {
                    setTranscriptError("Network issue while fetching transcript.");
                    setTranscriptWaiting(false);
                    setShouldPollTranscript(false);
                }
            }
        };

        pollTranscript();
        const timer = setInterval(pollTranscript, POLL_INTERVAL_MS);

        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [callCompleted, conversationId, shouldPollTranscript]);

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setErrorMessage(null);
        setStatusMessage(null);
        setTranscriptError(null);

        if (!phoneNumber.trim()) {
            setErrorMessage("Please enter a phone number.");
            return;
        }

        if (!isValidE164PhoneNumber(phoneNumber)) {
            setErrorMessage("Use E.164 format, for example +12145551234.");
            return;
        }

        setIsSubmitting(true);
        setConversationId(null);
        setCallCompleted(false);
        setShouldPollStatus(false);
        setShouldPollTranscript(false);
        setTranscript([]);
        setTranscriptText("");
        setTranscriptWaiting(false);

        try {
            const response = await fetch("/api/share-market-call", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    phoneNumber: phoneNumber.trim(),
                    market,
                }),
            });

            const payload = (await response.json()) as ShareMarketCallStartResponse;

            if (!response.ok || !payload.success || !payload.conversationId) {
                setErrorMessage(
                    payload.message ?? "Could not start the call. Please try again.",
                );
                return;
            }

            setConversationId(payload.conversationId);
            setShouldPollStatus(true);
            setStatusMessage(payload.message);
        } catch {
            setErrorMessage("Network error while starting the call.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function copyTranscript() {
        const body = transcriptText || transcript.map((line) => line.text).join("\n");
        if (!body.trim()) {
            return;
        }

        try {
            await navigator.clipboard.writeText(body);
            setStatusMessage("Transcript copied to clipboard.");
        } catch {
            setStatusMessage("Could not copy transcript.");
        }
    }

    const shownTranscript =
        expanded || !longTranscript ? transcript : transcript.slice(0, 6);

    return (
        <Card>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <CardTitle>Share This Market</CardTitle>
                    <CardDescription className="mt-2">
                        HackOdds will call this number and give a quick pitch for this market.
                    </CardDescription>
                </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                <p className="text-sm font-semibold text-slate-100">{market.title}</p>
                {market.description ? (
                    <p className="mt-1 text-xs text-slate-300">{market.description}</p>
                ) : null}
                {cardSummary ? (
                    <p className="mt-2 text-xs text-slate-400">{cardSummary}</p>
                ) : null}
            </div>

            <form className="mt-4 space-y-3" onSubmit={handleSubmit}>
                <label className="block text-xs text-slate-300" htmlFor="share-phone-input">
                    Phone number
                </label>
                <input
                    id="share-phone-input"
                    type="tel"
                    placeholder="+12145551234"
                    value={phoneNumber}
                    onChange={(event) => setPhoneNumber(event.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    autoComplete="tel"
                />

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                    {isSubmitting ? "Starting call..." : "Call and Share Market"}
                </Button>
            </form>

            {errorMessage ? (
                <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {errorMessage}
                </p>
            ) : null}

            {statusMessage ? (
                <p className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
                    {statusMessage}
                </p>
            ) : null}

            {conversationId ? (
                <p className="mt-2 text-[11px] text-slate-500">Call id: {conversationId}</p>
            ) : null}

            {(callCompleted || transcriptWaiting || transcript.length > 0 || transcriptError) ? (
                <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-100">Call Transcript</p>
                        {transcript.length > 0 || transcriptText ? (
                            <Button type="button" size="sm" variant="outline" onClick={copyTranscript}>
                                Copy transcript
                            </Button>
                        ) : null}
                    </div>

                    {transcriptWaiting ? (
                        <p className="mt-3 text-xs text-slate-400">Transcript not available yet.</p>
                    ) : null}

                    {transcriptError ? (
                        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-2 text-xs text-amber-100">
                            {transcriptError}
                        </p>
                    ) : null}

                    {shownTranscript.length > 0 ? (
                        <div className="mt-3 space-y-2">
                            {shownTranscript.map((line, index) => (
                                <div
                                    key={`${line.timestamp ?? "no-ts"}-${index}`}
                                    className="rounded-lg border border-slate-800 px-2 py-2"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-medium text-slate-200">
                                            {line.speaker ?? "Speaker"}
                                        </p>
                                        {line.timestamp ? (
                                            <p className="text-[11px] text-slate-500">{line.timestamp}</p>
                                        ) : null}
                                    </div>
                                    <p className="mt-1 text-sm text-slate-100">{line.text}</p>
                                </div>
                            ))}
                        </div>
                    ) : null}

                    {!transcriptWaiting && !transcriptError && shownTranscript.length === 0 ? (
                        <p className="mt-3 text-xs text-slate-400">
                            Transcript not available yet.
                        </p>
                    ) : null}

                    {longTranscript ? (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="mt-2"
                            onClick={() => setExpanded((value) => !value)}
                        >
                            {expanded ? "Show less" : "Show full transcript"}
                        </Button>
                    ) : null}
                </div>
            ) : null}
        </Card>
    );
}
