import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/layout/navbar";
import { Sidebar } from "@/components/layout/sidebar";
import { WalletContextProvider } from "@/components/wallet/wallet-provider";

const geistSans = Geist({
    variable: "--font-geist-sans",
    subsets: ["latin"],
});

const geistMono = Geist_Mono({
    variable: "--font-geist-mono",
    subsets: ["latin"],
});

export const metadata: Metadata = {
    title: "HackOdds",
    description: "Free-to-play hackathon prediction market MVP",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html
            lang="en"
            className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
        >
            <body className="min-h-full bg-slate-950 text-slate-100">
                <WalletContextProvider>
                    <Navbar />
                    <div className="mx-auto flex w-full max-w-7xl flex-1">
                        <Sidebar />
                        <main className="w-full flex-1 p-4 sm:p-6">
                            {children}
                        </main>
                    </div>
                </WalletContextProvider>
            </body>
        </html>
    );
}
