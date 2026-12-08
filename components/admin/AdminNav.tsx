"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Award, Briefcase, LayoutDashboard, Menu, ScrollText, Users, UserCog, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";

type Item = { href: string; label: string; icon: typeof Briefcase; count?: number; exact?: boolean };

function Links({ items, onNavigate }: { items: Item[]; onNavigate?: () => void }) {
  const pathname = usePathname() ?? "";
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex h-10 items-center gap-3 rounded-control px-3 text-small transition-colors",
                active ? "bg-sidebar-accent font-medium text-foreground shadow-[var(--shadow-raised)]" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {item.count ? (
                <span className="rounded-full bg-primary px-2 text-micro leading-5 font-semibold text-primary-foreground">{item.count}</span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Sidebar links, and a drawer below the lg breakpoint. */
export function AdminNav({ isOwner, newCount, brand, mode }: { isOwner: boolean; newCount: number; brand: ReactNode; mode: "sidebar" | "mobile" }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the drawer after navigation
  useEffect(() => setOpen(false), [pathname]);

  const items: Item[] = [
    { href: "/bodhidesk", label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: "/bodhidesk/jobs", label: "Jobs", icon: Briefcase },
    { href: "/bodhidesk/applications", label: "Applications", icon: Users, count: newCount },
    { href: "/bodhidesk/qualified", label: "Qualified", icon: Award },
    ...(isOwner
      ? [
          { href: "/bodhidesk/admins", label: "Admins", icon: UserCog },
          { href: "/bodhidesk/audit", label: "Audit log", icon: ScrollText },
        ]
      : []),
  ];

  if (mode === "sidebar")
    return (
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-sidebar px-3 py-4 lg:flex">
        <div className="px-2 pb-5">{brand}</div>
        <nav aria-label="Hiring panel">
          <Links items={items} />
        </nav>
      </aside>
    );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex size-10 items-center justify-center rounded-control text-muted-foreground hover:bg-muted lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-5" aria-hidden />
      </button>
      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-foreground/30" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar px-3 py-4 shadow-[var(--shadow-sheet)]">
            <div className="flex items-center justify-between px-2 pb-5">
              {brand}
              <button type="button" onClick={() => setOpen(false)} className="inline-flex size-10 items-center justify-center rounded-control hover:bg-muted" aria-label="Close menu">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <nav aria-label="Hiring panel">
              <Links items={items} onNavigate={() => setOpen(false)} />
            </nav>
          </div>
        </div>
      ) : null}
    </>
  );
}
