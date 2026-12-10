"use client";

// Large, phone-friendly form controls for the public application form.

import { cn } from "@/lib/utils";

export const inputClass =
  "h-12 w-full rounded-xl border border-input bg-input/30 px-4 text-base text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function Field({
  label,
  help,
  required,
  requiredLabel,
  optionalLabel,
  error,
  children,
  htmlFor,
}: {
  label: string;
  help?: string;
  required?: boolean;
  requiredLabel?: string;
  optionalLabel?: string;
  error?: boolean;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={htmlFor} className="block text-base font-medium leading-snug">
        {label}{" "}
        {required && requiredLabel ? (
          <span className="text-sm font-normal text-warning">({requiredLabel})</span>
        ) : !required && optionalLabel ? (
          <span className="text-sm font-normal text-muted-foreground">({optionalLabel})</span>
        ) : null}
      </label>
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      <div className={cn(error && "rounded-xl ring-2 ring-destructive/60")}>{children}</div>
    </div>
  );
}

export function TextInput({
  id,
  value,
  onChange,
  type = "text",
  autoComplete,
  inputMode,
  maxLength,
  invalid,
}: {
  id: string;
  value: string | undefined;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  maxLength?: number;
  invalid?: boolean;
}) {
  return (
    <input
      id={id}
      type={type}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete}
      inputMode={inputMode}
      maxLength={maxLength}
      aria-invalid={invalid || undefined}
      className={inputClass}
    />
  );
}

/** Two big buttons for a yes/no question. */
export function YesNo({
  label,
  value,
  onChange,
  yes,
  no,
  required,
  requiredLabel,
  invalid,
}: {
  label: string;
  value: boolean | undefined;
  onChange: (value: boolean) => void;
  yes: string;
  no: string;
  required?: boolean;
  requiredLabel?: string;
  invalid?: boolean;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-medium leading-snug">
        {label} {required && requiredLabel && <span className="text-sm font-normal text-warning">({requiredLabel})</span>}
      </legend>
      <div className={cn("grid grid-cols-2 gap-3 pt-1", invalid && "rounded-xl ring-2 ring-destructive/60")}>
        {[
          { v: true, text: yes },
          { v: false, text: no },
        ].map((opt) => (
          <button
            key={String(opt.v)}
            type="button"
            aria-pressed={value === opt.v}
            onClick={() => onChange(opt.v)}
            className={cn(
              "h-12 rounded-xl border text-base font-medium transition-colors",
              value === opt.v ? "border-primary bg-primary text-primary-foreground" : "border-input bg-input/30 hover:bg-input/50"
            )}
          >
            {opt.text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** One choice from a list, shown as large radio cards. */
export function ChoiceCards({
  name,
  label,
  options,
  value,
  onChange,
  required,
  requiredLabel,
  invalid,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  value: string | undefined;
  onChange: (value: string) => void;
  required?: boolean;
  requiredLabel?: string;
  invalid?: boolean;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-medium leading-snug">
        {label} {required && requiredLabel && <span className="text-sm font-normal text-warning">({requiredLabel})</span>}
      </legend>
      <div className={cn("grid gap-2 pt-1", invalid && "rounded-xl ring-2 ring-destructive/60")}>
        {options.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-base transition-colors",
              value === opt.value ? "border-primary bg-primary/15" : "border-input bg-input/30 hover:bg-input/50"
            )}
          >
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              onChange={() => onChange(opt.value)}
              className="size-5 accent-[var(--color-primary)]"
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Several choices from a list, shown as large checkbox cards. */
export function CheckboxCards({
  label,
  help,
  options,
  values,
  onChange,
  max,
  required,
  requiredLabel,
  invalid,
}: {
  label: string;
  help?: string;
  options: { value: string; label: string; note?: string }[];
  values: string[];
  onChange: (values: string[]) => void;
  max?: number;
  required?: boolean;
  requiredLabel?: string;
  invalid?: boolean;
}) {
  const toggle = (v: string) => {
    if (values.includes(v)) onChange(values.filter((x) => x !== v));
    else if (!max || values.length < max) onChange([...values, v]);
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-medium leading-snug">
        {label} {required && requiredLabel && <span className="text-sm font-normal text-warning">({requiredLabel})</span>}
      </legend>
      {help && <p className="text-sm text-muted-foreground">{help}</p>}
      <div className={cn("grid gap-2 pt-1", invalid && "rounded-xl ring-2 ring-destructive/60")}>
        {options.map((opt) => {
          const checked = values.includes(opt.value);
          return (
            <label
              key={opt.value}
              className={cn(
                "flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-base transition-colors",
                checked ? "border-primary bg-primary/15" : "border-input bg-input/30 hover:bg-input/50"
              )}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(opt.value)}
                className="mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]"
              />
              <span>
                {opt.label}
                {opt.note && <span className="block text-sm text-muted-foreground">{opt.note}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SelectInput({
  id,
  value,
  onChange,
  options,
  placeholder,
}: {
  id: string;
  value: string | undefined;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
}) {
  return (
    <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, "appearance-auto")}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
