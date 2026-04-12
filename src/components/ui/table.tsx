import { HTMLAttributes, TableHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Table({
    className,
    ...props
}: TableHTMLAttributes<HTMLTableElement>) {
    return (
        <table
            className={cn("w-full text-left text-sm", className)}
            {...props}
        />
    );
}

export function TableHead({
    className,
    ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
    return (
        <thead
            className={cn(
                "text-xs uppercase tracking-wide text-slate-400",
                className,
            )}
            {...props}
        />
    );
}

export function TableBody({
    className,
    ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
    return (
        <tbody
            className={cn("divide-y divide-slate-800", className)}
            {...props}
        />
    );
}

export function Tr({
    className,
    ...props
}: HTMLAttributes<HTMLTableRowElement>) {
    return <tr className={cn("hover:bg-slate-900/60", className)} {...props} />;
}

export function Th({
    className,
    ...props
}: HTMLAttributes<HTMLTableCellElement>) {
    return <th className={cn("px-3 py-3 font-medium", className)} {...props} />;
}

export function Td({
    className,
    ...props
}: HTMLAttributes<HTMLTableCellElement>) {
    return <td className={cn("px-3 py-3", className)} {...props} />;
}
