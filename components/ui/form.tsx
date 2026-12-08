import type { InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

/** Input classes shared by the contact form, the apply form and the hiring panel. */
export const inputClass =
  "block w-full rounded-control border bg-card px-3.5 py-2.5 text-body text-foreground placeholder:text-muted-foreground " +
  "transition-colors duration-200 focus:border-primary disabled:opacity-60";

export const borderFor = (error?: string | null) => (error ? "border-destructive" : "border-input");

type FieldProps = {
  id: string;
  label: ReactNode;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: string | null;
  className?: string;
  children: ReactNode;
};

/** Label, optional hint, control and error, wired with ids for aria-describedby. */
export function Field({ id, label, required, optional, hint, error, className, children }: FieldProps) {
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className="text-small font-semibold text-foreground">
        {label} {required ? <span aria-hidden>*</span> : null}
        {optional ? <span className="font-normal text-muted-foreground">(optional)</span> : null}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="mt-0.5 text-small text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <div className="mt-2">{children}</div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-small text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** aria props for a control inside <Field>. */
export function describe(id: string, { hint, error }: { hint?: unknown; error?: string | null }) {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return { "aria-invalid": error ? (true as const) : undefined, "aria-describedby": ids || undefined };
}

export function TextInput({ error, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { error?: string | null }) {
  return <input {...rest} className={cx(inputClass, borderFor(error), className)} />;
}

export function TextArea({ error, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string | null; ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea {...rest} className={cx(inputClass.replace("rounded-control", "rounded-2xl"), "resize-y", borderFor(error), className)} />;
}

export function Select({ error, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { error?: string | null }) {
  return (
    <select {...rest} className={cx(inputClass, "h-12", borderFor(error), className)}>
      {children}
    </select>
  );
}

/** "Please fix N fields." box that takes focus. */
export function ErrorSummary({
  errors,
  idFor,
  summaryRef,
  order,
}: {
  errors: Record<string, string>;
  idFor: (name: string) => string;
  summaryRef?: Ref<HTMLDivElement>;
  order?: string[];
}) {
  const names = (order ?? Object.keys(errors)).filter((n) => errors[n]);
  if (names.length === 0) return null;
  return (
    <div ref={summaryRef} tabIndex={-1} role="alert" className="mb-8 rounded-control border border-destructive px-4 py-3">
      <p className="font-semibold text-destructive">{names.length === 1 ? "Please fix 1 field." : `Please fix ${names.length} fields.`}</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-small">
        {names.map((name) => (
          <li key={name}>
            <a href={`#${idFor(name)}`} className="text-foreground underline underline-offset-4">
              {errors[name]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
