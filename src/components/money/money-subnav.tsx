"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const links: Array<{ href: string; label: string; exact?: boolean }> = [
  { href: "/money", label: "Overview", exact: true },
  { href: "/money/plan", label: "Plan" },
  { href: "/money/cards", label: "Cards" },
  { href: "/money/transactions", label: "Transactions" },
  { href: "/money/recurring", label: "Recurring" },
  { href: "/money/loans", label: "Loans" },
  { href: "/money/goals", label: "Goals" },
  { href: "/money/settings", label: "Settings" },
];

export function MoneySubnav() {
  const pathname = usePathname();

  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1">
      {links.map((link) => {
        const active = link.exact
          ? pathname === link.href
          : pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={cn(
              "inline-flex h-11 shrink-0 items-center rounded-lg px-3 text-sm font-medium transition-colors",
              active
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
