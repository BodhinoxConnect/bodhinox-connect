"use client";

import { useEffect, useState } from "react";
import { buttonClasses } from "@/components/ui/Button";

/** Phone-only "Apply now" bar. Hides while the application form is on screen, so it never sits next to Submit. */
export function StickyApplyBar() {
  const [formInView, setFormInView] = useState(false);

  useEffect(() => {
    const form = document.getElementById("apply");
    if (!form) return;
    const io = new IntersectionObserver(([e]) => setFormInView(e.isIntersecting), { rootMargin: "0px 0px -80px 0px" });
    io.observe(form);
    return () => io.disconnect();
  }, []);

  return (
    <div
      aria-hidden={formInView}
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-border bg-glass p-3 backdrop-blur-xl transition-transform duration-200 lg:hidden ${
        formInView ? "pointer-events-none translate-y-full" : "translate-y-0"
      }`}
    >
      <a href="#apply" tabIndex={formInView ? -1 : undefined} className={`${buttonClasses({ variant: "primary", size: "md" })} w-full`}>
        Apply now
      </a>
    </div>
  );
}
