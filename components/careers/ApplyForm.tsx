"use client";

import Link from "next/link";
import { CheckCircle2, FileText, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { cx } from "@/components/ui/cx";
import { describe, ErrorSummary, Field, Select, TextArea, TextInput } from "@/components/ui/form";
import { noticePeriods, RESUME_MAX_BYTES, RESUME_MIN_BYTES } from "@/content/careers";
import { formatBytes } from "@/lib/careers/format";
import { applicationSchema, fieldErrors } from "@/lib/careers/schemas";

type Values = {
  full_name: string;
  email: string;
  phone: string;
  current_location: string;
  current_title: string;
  current_company: string;
  experience_years: string;
  notice_period: string;
  expected_salary: string;
  linkedin_url: string;
  portfolio_url: string;
  cover_note: string;
  consent: boolean;
};

const EMPTY: Values = {
  full_name: "",
  email: "",
  phone: "",
  current_location: "",
  current_title: "",
  current_company: "",
  experience_years: "",
  notice_period: "",
  expected_salary: "",
  linkedin_url: "",
  portfolio_url: "",
  cover_note: "",
  consent: false,
};

const ORDER = [
  "full_name",
  "email",
  "phone",
  "current_location",
  "current_title",
  "current_company",
  "experience_years",
  "notice_period",
  "expected_salary",
  "linkedin_url",
  "portfolio_url",
  "resume",
  "cover_note",
  "consent",
];

type Status =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done"; refCode: string; email: string }
  | { kind: "error"; message: string; closed?: boolean };

function validate(v: Values, jobId: string, file: File | null): Record<string, string> {
  const res = applicationSchema.safeParse({ ...v, jobId });
  const errors = res.success ? {} : fieldErrors(res.error);
  delete errors.jobId;
  if (!file) errors.resume = "Attach your resume.";
  else if (!/\.(pdf|docx?|DOCX?|PDF)$/.test(file.name)) errors.resume = "Upload a PDF, DOC or DOCX file.";
  else if (file.size > RESUME_MAX_BYTES) errors.resume = "The resume is larger than 3 MB.";
  else if (file.size < RESUME_MIN_BYTES) errors.resume = "This file looks empty.";
  return errors;
}

export function ApplyForm({ jobId, jobTitle, internship, email }: { jobId: string; jobTitle: string; internship: boolean; email: string }) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [v, setV] = useState<Values>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const startedAt = useRef<number>(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const honeypot = useRef<HTMLInputElement>(null);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  function update<K extends keyof Values>(k: K, value: Values[K]) {
    const next = { ...v, [k]: value };
    setV(next);
    if (submitted) setErrors(validate(next, jobId, file));
    if (status.kind === "error") setStatus({ kind: "idle" });
  }

  function pickFile(f: File | null) {
    setFile(f);
    if (submitted) setErrors(validate(v, jobId, f));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    const found = validate(v, jobId, file);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    setStatus({ kind: "sending" });
    const body = new FormData();
    body.set("jobId", jobId);
    for (const [k, val] of Object.entries(v)) body.set(k, String(val));
    body.set("website", honeypot.current?.value ?? "");
    body.set("elapsedMs", String(Date.now() - startedAt.current));
    body.set("resume", file as File);

    let next: Status;
    try {
      const res = await fetch("/api/careers/apply", { method: "POST", body });
      const data = (await res.json().catch(() => ({}))) as { refCode?: string; fieldErrors?: Record<string, string> };
      if (res.status === 201 && data.refCode) next = { kind: "done", refCode: data.refCode, email: v.email.trim() };
      else if (res.status === 422 && data.fieldErrors) {
        setErrors(data.fieldErrors);
        setStatus({ kind: "idle" });
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      } else if (res.status === 409) next = { kind: "error", message: "You have already applied for this role with this email address." };
      else if (res.status === 410) next = { kind: "error", message: "This role has just closed.", closed: true };
      else if (res.status === 429) next = { kind: "error", message: "Too many applications from this network. Please try again later." };
      else if (res.status === 413) next = { kind: "error", message: "The resume is larger than 3 MB." };
      else throw new Error(String(res.status));
    } catch {
      next = { kind: "error", message: `We could not send your application. Please try again, or email it to ${email}.` };
    }
    setStatus(next);
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  if (status.kind === "done") {
    return (
      <div ref={resultRef} tabIndex={-1} role="status" className="rounded-card border border-border bg-card p-6 sm:p-8">
        <CheckCircle2 className="size-8 text-success" aria-hidden />
        <p className="mt-3 text-h3">Application received</p>
        <p className="mt-2 text-body text-muted-foreground">
          Thank you for applying for <span className="text-foreground">{jobTitle}</span>. We will contact you at{" "}
          <span className="text-foreground">{status.email}</span> if there is a match.
        </p>
        <p className="mt-4 text-small text-muted-foreground">
          Your reference: <span className="font-mono font-medium text-foreground select-all">{status.refCode}</span>
        </p>
        <Link href="/careers" className={cx(buttonClasses({ variant: "secondary", size: "md" }), "mt-6")}>
          See other roles
        </Link>
      </div>
    );
  }

  const sending = status.kind === "sending";
  const err = (n: string) => errors[n] ?? null;
  const input = (name: keyof Values, extra: Record<string, unknown> = {}, hint?: string) => (
    <TextInput
      id={id(name)}
      name={name}
      value={v[name] as string}
      onChange={(e) => update(name, e.target.value as never)}
      readOnly={sending}
      error={err(name)}
      {...describe(id(name), { hint, error: err(name) })}
      {...extra}
    />
  );

  return (
    <div>
      <ErrorSummary errors={errors} idFor={id} summaryRef={summaryRef} order={ORDER} />

      <form noValidate onSubmit={onSubmit} aria-describedby={id("required-note")}>
        <p id={id("required-note")} className="text-small text-muted-foreground">
          Fields marked <span aria-hidden>*</span>
          <span className="sr-only">with an asterisk</span> are required.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <Field id={id("full_name")} label="Full name" required error={err("full_name")}>
            {input("full_name", { autoComplete: "name", "aria-required": true })}
          </Field>
          <Field id={id("email")} label="Email" required error={err("email")}>
            {input("email", { type: "email", inputMode: "email", autoComplete: "email", "aria-required": true })}
          </Field>
          <Field id={id("phone")} label="Phone" required hint="Include the country code, for example +91." error={err("phone")}>
            {input("phone", { type: "tel", inputMode: "tel", autoComplete: "tel", "aria-required": true }, "hint")}
          </Field>
          <Field id={id("current_location")} label="Current city" required error={err("current_location")}>
            {input("current_location", { autoComplete: "address-level2", "aria-required": true })}
          </Field>
          <Field id={id("current_title")} label="Current role" optional error={err("current_title")}>
            {input("current_title", { autoComplete: "organization-title" })}
          </Field>
          <Field id={id("current_company")} label="Current company" optional error={err("current_company")}>
            {input("current_company", { autoComplete: "organization" })}
          </Field>
          <Field id={id("experience_years")} label="Total experience (years)" required hint="Use 0 if this is your first job." error={err("experience_years")}>
            {input("experience_years", { type: "number", inputMode: "decimal", min: 0, max: 50, step: 0.5, "aria-required": true }, "hint")}
          </Field>
          <Field id={id("notice_period")} label={internship ? "When can you start?" : "Notice period"} required error={err("notice_period")}>
            <Select
              id={id("notice_period")}
              name="notice_period"
              value={v.notice_period}
              onChange={(e) => update("notice_period", e.target.value)}
              disabled={sending}
              error={err("notice_period")}
              aria-required
              {...describe(id("notice_period"), { error: err("notice_period") })}
            >
              <option value="">Choose one</option>
              {Object.entries(noticePeriods).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={id("expected_salary")} label={internship ? "Expected stipend" : "Expected salary"} optional error={err("expected_salary")}>
            {input("expected_salary", { placeholder: internship ? "For example ₹15,000 a month" : "For example ₹8,00,000 a year" })}
          </Field>
          <Field id={id("linkedin_url")} label="LinkedIn profile" optional error={err("linkedin_url")}>
            {input("linkedin_url", { type: "url", inputMode: "url", placeholder: "https://www.linkedin.com/in/…" })}
          </Field>
          <Field id={id("portfolio_url")} label="Portfolio or GitHub" optional className="sm:col-span-2" error={err("portfolio_url")}>
            {input("portfolio_url", { type: "url", inputMode: "url", placeholder: "https://" })}
          </Field>

          <Field id={id("resume")} label="Resume" required hint="PDF, DOC or DOCX, up to 3 MB." className="sm:col-span-2" error={err("resume")}>
            <label
              htmlFor={id("resume")}
              className={cx(
                "flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-control border border-dashed bg-card px-4 py-4 transition-colors hover:border-primary",
                err("resume") ? "border-destructive" : "border-input",
              )}
            >
              {file ? <FileText className="size-5 shrink-0 text-primary" aria-hidden /> : <Upload className="size-5 shrink-0 text-muted-foreground" aria-hidden />}
              <span className="min-w-0 text-small">
                {file ? (
                  <>
                    <span className="block truncate font-medium text-foreground">{file.name}</span>
                    <span className="text-muted-foreground">{formatBytes(file.size)} · choose another file</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Choose a file from your device</span>
                )}
              </span>
            </label>
            <input
              id={id("resume")}
              name="resume"
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              disabled={sending}
              aria-required
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              {...describe(id("resume"), { hint: true, error: err("resume") })}
            />
          </Field>

          <Field
            id={id("cover_note")}
            label="Cover note"
            optional
            hint={`${v.cover_note.length.toLocaleString("en-IN")} / 2,000 characters`}
            className="sm:col-span-2"
            error={err("cover_note")}
          >
            <TextArea
              id={id("cover_note")}
              name="cover_note"
              rows={5}
              maxLength={2000}
              value={v.cover_note}
              onChange={(e) => update("cover_note", e.target.value)}
              readOnly={sending}
              error={err("cover_note")}
              {...describe(id("cover_note"), { hint: true, error: err("cover_note") })}
            />
          </Field>

          {/* Spam trap: hidden from people and assistive technology. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor={id("website")}>Leave this empty</label>
            <input ref={honeypot} id={id("website")} name="website" type="text" tabIndex={-1} autoComplete="off" />
          </div>

          <div className="sm:col-span-2">
            <div className="flex items-start gap-3">
              <input
                id={id("consent")}
                name="consent"
                type="checkbox"
                checked={v.consent}
                onChange={(e) => update("consent", e.target.checked)}
                disabled={sending}
                aria-required
                {...describe(id("consent"), { error: err("consent") })}
                className="mt-1 size-5 shrink-0 accent-primary"
              />
              <label htmlFor={id("consent")} className="text-small text-foreground">
                I agree that Bodhinox Connect may store and use these details and my resume to assess my application, as described
                in the{" "}
                <Link href="/privacy#job-applicants" className="text-primary underline underline-offset-4 hover:text-primary-hover">
                  privacy policy
                </Link>
                . <span aria-hidden>*</span>
              </label>
            </div>
            {err("consent") ? (
              <p id={`${id("consent")}-error`} className="mt-1.5 text-small text-destructive">
                {err("consent")}
              </p>
            ) : null}
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <button type="submit" disabled={sending} className={buttonClasses({ variant: "primary", size: "lg" })}>
            {sending ? "Sending application…" : "Submit application"}
          </button>
        </div>
      </form>

      <div aria-live="polite">
        {status.kind === "error" ? (
          <div ref={resultRef} tabIndex={-1} className="mt-6 rounded-control border border-destructive px-5 py-4">
            <p className="font-semibold text-destructive">{status.message}</p>
            {status.closed ? (
              <Link href="/careers" className="mt-2 inline-block text-small text-primary underline underline-offset-4">
                See open roles
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
