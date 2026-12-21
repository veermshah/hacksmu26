import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { themeInitScript } from "@/components/ui/theme-toggle";

export const metadata: Metadata = {
    title: {
        default: "HackOdds: live predictions for your hackathon",
        template: "%s · HackOdds",
    },
    description:
        "A free-to-play live prediction game organizers run during their event. Free credits, live odds, results settled publicly on Solana.",
    applicationName: "HackOdds",
};

export const viewport: Viewport = {
    themeColor: "#0a0c10",
    colorScheme: "dark light",
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="en" data-theme="dark" suppressHydrationWarning className="h-full">
            <head>
                <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
            </head>
            <body className="min-h-full bg-bg text-fg antialiased">
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}
