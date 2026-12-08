import type { Metadata } from "next";
import type { ReactNode } from "react";
import { isDbConfigured } from "@/lib/server/env";

export const metadata: Metadata = {
  title: { default: "Bodhidesk", template: "%s | Bodhidesk" },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

/** Always rendered per request: every page reads the session cookie, and nothing here may be cached. */
export const dynamic = "force-dynamic";

/** The hiring panel. Never indexed (also robots.txt and X-Robots-Tag in next.config.ts). */
export default function Layout({ children }: { children: ReactNode }) {
  if (!isDbConfigured()) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 text-center">
        <h1 className="text-h3">Hiring panel is not configured</h1>
        <p className="mt-2 text-small text-muted-foreground">Set the database settings for this deployment, then reload.</p>
      </div>
    );
  }
  return children;
}
