import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo variant="mark" height={40} />
          <p className="text-h3 font-semibold">Bodhidesk</p>
        </div>
        <div className="rounded-card border border-border bg-card p-6 shadow-[var(--shadow-soft)] sm:p-8">{children}</div>
      </div>
    </div>
  );
}
