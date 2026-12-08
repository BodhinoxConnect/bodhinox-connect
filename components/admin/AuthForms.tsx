"use client";

import { useActionState, useId } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { describe, Field, TextInput } from "@/components/ui/form";
import { changePassword, login, setPassword, type FormState } from "@/lib/actions/auth";

function Message({ state }: { state: FormState }) {
  if (!state?.message) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={cx("rounded-control px-4 py-3 text-small", state.ok ? "bg-success-soft" : "bg-destructive-soft text-destructive")}>
      {state.message}
    </p>
  );
}

function Password({ name, label, state, autoComplete, hint }: { name: string; label: string; state: FormState; autoComplete: string; hint?: string }) {
  const uid = useId();
  const id = `${uid}-${name}`;
  const error = state?.fieldErrors?.[name] ?? null;
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <TextInput id={id} name={name} type="password" autoComplete={autoComplete} required maxLength={128} error={error} {...describe(id, { hint, error })} />
    </Field>
  );
}

export function LoginForm({ notice }: { notice?: string }) {
  const [state, action, pending] = useActionState(login, null);
  const uid = useId();
  return (
    <form action={action} className="space-y-5">
      {notice && !state ? (
        <p role="status" className="rounded-control bg-success-soft px-4 py-3 text-small">
          {notice}
        </p>
      ) : null}
      <Message state={state} />
      <Field id={`${uid}-email`} label="Email">
        <TextInput id={`${uid}-email`} name="email" type="email" autoComplete="username" required maxLength={254} />
      </Field>
      <Password name="password" label="Password" state={state} autoComplete="current-password" />
      <button type="submit" disabled={pending} className={cx(buttonClasses({ variant: "primary", size: "md" }), "w-full")}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export function SetPasswordForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState(setPassword, null);
  return (
    <form action={action} className="space-y-5">
      <Message state={state} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="email" value={email} autoComplete="username" />
      <Password name="password" label="New password" hint="At least 12 characters. A short sentence works well." state={state} autoComplete="new-password" />
      <Password name="confirm" label="Type it again" state={state} autoComplete="new-password" />
      <button type="submit" disabled={pending} className={cx(buttonClasses({ variant: "primary", size: "md" }), "w-full")}>
        {pending ? "Saving…" : "Set password"}
      </button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, null);
  return (
    <form action={action} className="max-w-md space-y-5">
      <Message state={state} />
      <Password name="current" label="Current password" state={state} autoComplete="current-password" />
      <Password name="password" label="New password" hint="At least 12 characters." state={state} autoComplete="new-password" />
      <Password name="confirm" label="Type the new password again" state={state} autoComplete="new-password" />
      <button type="submit" disabled={pending} className={buttonClasses({ variant: "primary", size: "md" })}>
        {pending ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}
