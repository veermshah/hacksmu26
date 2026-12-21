import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { signInHref } from "@/components/session/links";

export function SignInPrompt({
    icon,
    title,
    description,
    next,
}: {
    icon?: LucideIcon;
    title: string;
    description: string;
    next: string;
}) {
    return (
        <EmptyState
            icon={icon}
            title={title}
            description={description}
            action={
                <Link href={signInHref(next)} className={buttonVariants({ size: "lg" })}>
                    Sign in
                </Link>
            }
        />
    );
}
