import Link from "next/link";
import { LogOut, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { logout } from "@/lib/actions/auth";
import type { Admin } from "@/lib/server/auth";
import { AdminNav } from "./AdminNav";

/** Hiring panel frame: sidebar, top bar, content column. */
export function AdminShell({ admin, newCount, children }: { admin: Admin; newCount: number; children: ReactNode }) {
  const brand = (
    <Link href="/bodhidesk" className="flex items-center gap-2.5">
      <Logo variant="mark" height={28} />
      <span className="text-body font-semibold">Bodhidesk</span>
    </Link>
  );
  return (
    <div className="flex min-h-dvh bg-background">
      <AdminNav mode="sidebar" isOwner={admin.role === "owner"} newCount={newCount} brand={brand} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-glass px-3 backdrop-blur-xl sm:px-5">
          <AdminNav mode="mobile" isOwner={admin.role === "owner"} newCount={newCount} brand={brand} />
          <span className="font-semibold lg:hidden">Bodhidesk</span>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle className="size-10" />
            <Link
              href="/bodhidesk/account"
              className="hidden h-10 items-center gap-2 rounded-control px-3 text-small text-muted-foreground hover:bg-muted hover:text-foreground sm:inline-flex"
            >
              <UserRound className="size-4" aria-hidden />
              <span className="text-foreground">{admin.name}</span>
              <span className="text-micro uppercase">{admin.role === "owner" ? "Owner" : "HR"}</span>
            </Link>
            <form action={logout}>
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-2 rounded-control px-3 text-small text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <LogOut className="size-4" aria-hidden />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </header>
        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8">{children}</div>
      </div>
    </div>
  );
}
