import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

export function slugify(value: string): string {
    return value
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-");
}

export function shortWallet(wallet: string, length = 4): string {
    if (wallet.length <= length * 2) {
        return wallet;
    }
    return `${wallet.slice(0, length)}...${wallet.slice(-length)}`;
}
