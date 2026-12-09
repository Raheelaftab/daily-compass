"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  CheckSquare,
  LayoutDashboard,
  Leaf,
  FileText,
  Settings,
  StickyNote,
  Wallet,
} from "lucide-react";

import { logout } from "@/actions/auth";
import { TimerPill } from "@/components/timer/timer-pill";
import { Button } from "@/components/ui/button";
import type { RunningTimer } from "@/lib/timer-ops";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Today", icon: CalendarDays },
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/notes", label: "Notes", icon: StickyNote },
  { href: "/habits", label: "Habits", icon: Leaf },
  { href: "/money", label: "Money", icon: Wallet },
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

type SidebarProps = {
  timer: RunningTimer | null;
};

export function Sidebar({ timer }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="hidden md:flex md:w-56 md:flex-col md:border-r md:bg-sidebar md:text-sidebar-foreground">
      <div className="space-y-3 border-b px-4 py-5">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Daily Compass
        </Link>
        <TimerPill timer={timer} className="w-full max-w-full justify-between" />
      </div>
      <nav className="flex flex-1 flex-col gap-1 p-3">
        {links.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/"
              ? pathname === "/"
              : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t p-3">
        <form action={logout}>
          <Button
            type="submit"
            variant="outline"
            className="h-11 w-full justify-start"
          >
            Log out
          </Button>
        </form>
      </div>
    </aside>
  );
}
