import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
    return (
        <article className="mx-auto max-w-2xl">
            <PageHeader title="Privacy" description="What HackOdds stores, and what is public." />
            <div className="space-y-6 leading-relaxed text-muted [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-fg [&_li]:ml-5 [&_li]:list-disc">
                <section>
                    <h2>What we store</h2>
                    <ul className="space-y-1">
                        <li>Your Solana wallet address (an embedded wallet is created for you if you sign in with email, Google or GitHub).</li>
                        <li>Your display name, if you set one.</li>
                        <li>Your trades, positions and balance.</li>
                        <li>A session cookie that keeps you signed in for up to 7 days.</li>
                    </ul>
                </section>
                <section>
                    <h2>What is public</h2>
                    <p>
                        Trades, balances and market results are recorded on the Solana devnet blockchain, which anyone can read.
                        Your wallet address and display name appear on leaderboards and activity feeds. Blockchain records
                        can’t be deleted.
                    </p>
                </section>
                <section>
                    <h2>Sign-in providers</h2>
                    <p>
                        Email, Google and GitHub sign-in are handled by our authentication provider, which shares your
                        verified sign-in with us so we can link it to your wallet. We don’t receive your passwords.
                    </p>
                </section>
                <section>
                    <h2>What we don’t do</h2>
                    <p>We don’t sell your data or show ads. We don’t ask for payment details, because nothing on HackOdds costs money.</p>
                </section>
                <section>
                    <h2>Questions</h2>
                    <p>Ask the organizer of your event, who can reach the HackOdds team.</p>
                </section>
            </div>
        </article>
    );
}
