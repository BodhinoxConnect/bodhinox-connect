"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createAdmin, createResetLink, deleteAdmin, setAdminActive, setAdminRole } from "@/lib/actions/admins";
import { revokeOtherSessions, revokeSession } from "@/lib/actions/auth";
import { ActionButton } from "@/components/admin/ActionButton";
import { buttonClasses } from "@/components/ui/Button";
import { describe, Field, Select, TextInput } from "@/components/ui/form";

/** Shows a one-time link with a copy button. The link is never stored in plain text. */
function OneTimeLink({ link, sentNote, onClose }: { link: string; sentNote?: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="mt-4 rounded-control border border-primary bg-primary-soft p-4 text-small">
      <p className="font-semibold">
        {sentNote ? `${sentNote} If it does not arrive, send them this link yourself` : "Send this link to them yourself"} (it is shown once,
        works once, and expires in 48 hours):
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input readOnly value={link} aria-label="One-time link" className="min-w-0 flex-1 rounded-control border border-input bg-card px-3 py-2 font-mono text-micro" onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className={buttonClasses({ variant: "primary", size: "sm" })}
          onClick={async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <button type="button" className={buttonClasses({ variant: "ghost", size: "sm" })} onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

export function InviteAdminForm() {
  const router = useRouter();
  const [v, setV] = useState({ name: "", email: "", role: "hr" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const a = (k: string) => ({ id: `inv-${k}`, ...describe(`inv-${k}`, { error: errors[k] }) });

  return (
    <>
      <form
        noValidate
        className="grid gap-4 sm:grid-cols-[1fr_1fr_160px_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setMessage(null);
          start(async () => {
            const r = await createAdmin(v);
            if (!r.ok) {
              setErrors(r.fieldErrors ?? {});
              setMessage(r.fieldErrors ? null : r.message);
              return;
            }
            setErrors({});
            setV({ name: "", email: "", role: "hr" });
            setLink(r.link ?? null);
            setSentNote(r.message ?? null);
            router.refresh();
          });
        }}
      >
        <Field id="inv-name" label="Name" error={errors.name}>
          <TextInput {...a("name")} value={v.name} maxLength={80} error={errors.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </Field>
        <Field id="inv-email" label="Work email" error={errors.email}>
          <TextInput {...a("email")} type="email" value={v.email} maxLength={254} error={errors.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
        </Field>
        <Field id="inv-role" label="Role">
          <Select id="inv-role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>
            <option value="hr">Admin</option>
            <option value="owner">Owner</option>
          </Select>
        </Field>
        <button type="submit" disabled={pending} className={buttonClasses({ variant: "primary", size: "sm" })}>
          {pending ? "Adding…" : "Add admin"}
        </button>
      </form>
      {message ? (
        <p role="alert" className="mt-3 text-small text-destructive">
          {message}
        </p>
      ) : null}
      {link ? <OneTimeLink link={link} sentNote={sentNote} onClose={() => setLink(null)} /> : null}
    </>
  );
}

export function AdminRowTools({ id, name, active, role }: { id: string; name: string; active: boolean; role: "owner" | "hr" }) {
  const [link, setLink] = useState<string | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2">
        <ActionButton
          run={async () => {
            const r = await createResetLink(id);
            if (r.ok && r.link) {
              setLink(r.link);
              setSentNote(r.message ?? null);
            }
            return { ok: r.ok, message: r.ok ? undefined : r.message };
          }}
        >
          Reset link
        </ActionButton>
        <ActionButton run={() => setAdminRole(id, role === "owner" ? "hr" : "owner")}>{role === "owner" ? "Make admin" : "Make owner"}</ActionButton>
        <ActionButton
          run={() => setAdminActive(id, !active)}
          confirm={active ? { title: `Deactivate ${name}?`, body: "They are signed out at once and cannot sign in until reactivated.", confirmLabel: "Deactivate" } : undefined}
        >
          {active ? "Deactivate" : "Reactivate"}
        </ActionButton>
        <ActionButton
          variant="danger"
          run={() => deleteAdmin(id)}
          confirm={{ title: `Remove ${name}?`, body: "Their notes and history stay, shown as a removed admin.", confirmLabel: "Remove" }}
        >
          Remove
        </ActionButton>
      </div>
      {link ? <OneTimeLink link={link} sentNote={sentNote} onClose={() => setLink(null)} /> : null}
    </div>
  );
}

export function SessionTools({ id, current }: { id?: string; current?: boolean }) {
  if (!id)
    return (
      <ActionButton
        run={async () => {
          await revokeOtherSessions();
        }}
        confirm={{ title: "Sign out everywhere else?", confirmLabel: "Sign out others" }}
      >
        Sign out other devices
      </ActionButton>
    );
  if (current) return <span className="text-micro text-muted-foreground">This device</span>;
  return (
    <ActionButton
      variant="ghost"
      run={async () => {
        await revokeSession(id);
      }}
    >
      Sign out
    </ActionButton>
  );
}
