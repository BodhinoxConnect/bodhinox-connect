"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Renders the marketing header and footer everywhere except the hiring panel (/bodhidesk). */
export function SiteChrome({ header, footer, children }: { header: ReactNode; footer: ReactNode; children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const panel = pathname === "/bodhidesk" || pathname.startsWith("/bodhidesk/");
  return (
    <>
      {panel ? null : header}
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      {panel ? null : footer}
    </>
  );
}
