"use client";

export default function GlobalError({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
    return (
        <html lang="en">
            <body style={{ background: "#0a0c10", color: "#f2f4f7", fontFamily: "system-ui, sans-serif" }}>
                <main style={{ maxWidth: 420, margin: "20vh auto", padding: 24, textAlign: "center" }}>
                    <h1 style={{ fontSize: 24 }}>HackOdds hit an error</h1>
                    <p style={{ color: "#a0a8b8" }}>Reload to try again.</p>
                    <button
                        onClick={() => unstable_retry()}
                        style={{
                            marginTop: 16,
                            background: "#d4ff3a",
                            color: "#0a0c10",
                            border: 0,
                            borderRadius: 12,
                            padding: "12px 20px",
                            fontWeight: 600,
                        }}
                    >
                        Try again
                    </button>
                </main>
            </body>
        </html>
    );
}
