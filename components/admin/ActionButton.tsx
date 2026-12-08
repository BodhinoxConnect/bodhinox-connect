"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { inputClass } from "@/components/ui/form";

type Result = { ok: boolean; message?: string; id?: string } | void;

type Props = {
  /** Runs the server action. Return { ok, message }. */
  run: (input: string) => Promise<Result>;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  /** When set, a confirm dialog opens first. */
  confirm?: { title: string; body?: ReactNode; confirmLabel: string; typeToConfirm?: string; inputLabel?: string; inputRequired?: boolean };
  /** Navigate here after success. "{id}" is replaced with the result's id. */
  redirectTo?: string;
  className?: string;
};

/** A button that calls a server action, optionally behind a confirm dialog, then refreshes. */
export function ActionButton({ run, children, variant = "secondary", size = "sm", confirm, redirectTo, className }: Props) {
  const router = useRouter();
  const uid = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [text, setText] = useState("");

  const cls = buttonClasses({ variant, size, className });

  function go(input: string) {
    start(async () => {
      const res = await run(input);
      if (res && !res.ok) {
        setMessage({ ok: false, text: res.message ?? "Something went wrong." });
        return;
      }
      dialog.current?.close();
      setMessage(res?.message ? { ok: true, text: res.message } : null);
      const to = redirectTo?.includes("{id}") ? (res?.id ? redirectTo.replace("{id}", res.id) : null) : redirectTo;
      if (to) router.push(to);
      else router.refresh();
    });
  }

  const typedOk = !confirm?.typeToConfirm || text.trim().toUpperCase() === confirm.typeToConfirm;
  const inputOk = !confirm?.inputRequired || text.trim().length > 0;

  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={cls}
        onClick={() => {
          setMessage(null);
          if (confirm) {
            setText("");
            dialog.current?.showModal();
          } else go("");
        }}
      >
        {pending && !confirm ? "Working…" : children}
      </button>
      {message && !confirm ? (
        <span role={message.ok ? "status" : "alert"} className={cx("text-small", message.ok ? "text-success" : "text-destructive")}>
          {message.text}
        </span>
      ) : null}

      {confirm ? (
        <dialog
          ref={dialog}
          aria-labelledby={`${uid}-t`}
          className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-card border border-border bg-card p-0 text-foreground shadow-[var(--shadow-sheet)] backdrop:bg-foreground/30"
        >
          <form
            method="dialog"
            className="p-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (typedOk && inputOk) go(text);
            }}
          >
            <h2 id={`${uid}-t`} className="text-body font-semibold">
              {confirm.title}
            </h2>
            {confirm.body ? <div className="mt-2 text-small text-muted-foreground">{confirm.body}</div> : null}
            {confirm.typeToConfirm || confirm.inputLabel ? (
              <div className="mt-4">
                <label htmlFor={`${uid}-i`} className="text-small font-semibold">
                  {confirm.inputLabel ?? `Type ${confirm.typeToConfirm} to confirm`}
                </label>
                {confirm.typeToConfirm ? (
                  <input id={`${uid}-i`} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className={cx(inputClass, "mt-2 border-input")} />
                ) : (
                  <textarea id={`${uid}-i`} value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={500} className={cx(inputClass, "mt-2 border-input")} />
                )}
              </div>
            ) : null}
            {message && !message.ok ? (
              <p role="alert" className="mt-3 text-small text-destructive">
                {message.text}
              </p>
            ) : null}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className={buttonClasses({ variant: "secondary", size: "sm" })} onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending || !typedOk || !inputOk}
                className={buttonClasses({ variant: variant === "danger" ? "danger" : "primary", size: "sm" })}
              >
                {pending ? "Working…" : confirm.confirmLabel}
              </button>
            </div>
          </form>
        </dialog>
      ) : null}
    </>
  );
}
