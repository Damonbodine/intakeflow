"use client";

// The six steps of the public application form. Each step only renders
// inputs; apply-flow.tsx owns the answers, saving and navigation.

import {
  DraftAnswers,
  GENDERS,
  HOUSING_STATUSES,
  LANGUAGES,
  MAX_HOUSEHOLD_SIZE,
  MAX_PROGRAMS_PER_APPLICATION,
  NEEDS,
  REFERRAL_SOURCES,
  TEXT_LIMITS,
  URGENCY_LEVELS,
} from "@convex/lib/intakeAnswers";
import { IntakeText, Lang } from "@/lib/i18n/intake";
import { CheckboxCards, ChoiceCards, Field, inputClass, SelectInput, TextInput, YesNo } from "./fields";
import { ApplicantDocument, DocumentUploader } from "./document-uploader";
import { cn } from "@/lib/utils";

export type PublicProgram = {
  _id: string;
  name: string;
  description: string;
  category: string;
  location?: string;
  isFull: boolean;
};

export type StepProps = {
  t: IntakeText;
  lang: Lang;
  answers: DraftAnswers;
  set: (patch: Partial<DraftAnswers>) => void;
  invalid: (field: string) => boolean;
};

/** Which step holds each field the server can report as missing. */
export const STEP_OF_FIELD: Record<string, number> = {
  firstName: 1,
  lastName: 1,
  dateOfBirth: 1,
  contact: 1,
  phone: 1,
  email: 1,
  zipCode: 1,
  householdSize: 2,
  hasDependents: 2,
  isVeteran: 2,
  hasDisability: 2,
  income: 3,
  housingStatus: 4,
  urgency: 5,
  programIds: 5,
};

function opts(values: readonly string[], labels: Record<string, string>) {
  return values.map((v) => ({ value: v, label: labels[v] ?? v }));
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function AboutStep({ t, answers, set, invalid }: StepProps) {
  const req = { required: true, requiredLabel: t.required };
  const opt = { optionalLabel: t.optional };
  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label={t.fields.firstName} htmlFor="firstName" {...req} error={invalid("firstName")}>
          <TextInput id="firstName" value={answers.firstName} onChange={(v) => set({ firstName: v })} autoComplete="given-name" maxLength={TEXT_LIMITS.firstName} invalid={invalid("firstName")} />
        </Field>
        <Field label={t.fields.lastName} htmlFor="lastName" {...req} error={invalid("lastName")}>
          <TextInput id="lastName" value={answers.lastName} onChange={(v) => set({ lastName: v })} autoComplete="family-name" maxLength={TEXT_LIMITS.lastName} invalid={invalid("lastName")} />
        </Field>
      </div>
      <Field label={t.fields.dateOfBirth} htmlFor="dob" {...req} error={invalid("dateOfBirth")}>
        <input
          id="dob"
          type="date"
          value={answers.dateOfBirth ?? ""}
          max={todayIso()}
          min="1900-01-01"
          onChange={(e) => set({ dateOfBirth: e.target.value })}
          autoComplete="bday"
          aria-invalid={invalid("dateOfBirth") || undefined}
          className={inputClass}
        />
      </Field>
      <div className="space-y-4 rounded-xl border border-border p-4">
        <p className={cn("text-sm", invalid("contact") ? "font-medium text-destructive" : "text-muted-foreground")}>{t.fields.contactHelp}</p>
        <Field label={t.fields.phone} htmlFor="phone" error={invalid("phone") || invalid("contact")}>
          <TextInput id="phone" type="tel" value={answers.phone} onChange={(v) => set({ phone: v })} autoComplete="tel" inputMode="tel" maxLength={TEXT_LIMITS.phone} invalid={invalid("phone")} />
        </Field>
        <Field label={t.fields.email} help={t.fields.emailHelp} htmlFor="email" error={invalid("email") || invalid("contact")}>
          <TextInput id="email" type="email" value={answers.email} onChange={(v) => set({ email: v })} autoComplete="email" inputMode="email" maxLength={TEXT_LIMITS.email} invalid={invalid("email")} />
        </Field>
      </div>
      <Field label={t.fields.address} htmlFor="address" {...opt}>
        <TextInput id="address" value={answers.address} onChange={(v) => set({ address: v })} autoComplete="street-address" maxLength={TEXT_LIMITS.address} />
      </Field>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label={t.fields.city} htmlFor="city" {...opt}>
          <TextInput id="city" value={answers.city} onChange={(v) => set({ city: v })} autoComplete="address-level2" maxLength={TEXT_LIMITS.city} />
        </Field>
        <Field label={t.fields.state} htmlFor="state" {...opt}>
          <TextInput id="state" value={answers.state} onChange={(v) => set({ state: v })} autoComplete="address-level1" maxLength={TEXT_LIMITS.state} />
        </Field>
        <Field label={t.fields.zipCode} htmlFor="zip" {...req} error={invalid("zipCode")}>
          <TextInput id="zip" value={answers.zipCode} onChange={(v) => set({ zipCode: v })} autoComplete="postal-code" inputMode="numeric" maxLength={10} invalid={invalid("zipCode")} />
        </Field>
        <Field label={t.fields.county} htmlFor="county" {...opt}>
          <TextInput id="county" value={answers.county} onChange={(v) => set({ county: v })} maxLength={TEXT_LIMITS.county} />
        </Field>
      </div>
      <ChoiceCards name="gender" label={`${t.fields.gender} (${t.optional})`} options={opts(GENDERS, t.options.gender)} value={answers.gender} onChange={(v) => set({ gender: v })} />
      <Field label={t.fields.primaryLanguage} htmlFor="language" {...opt}>
        <SelectInput id="language" value={answers.primaryLanguage} onChange={(v) => set({ primaryLanguage: v || undefined })} options={opts(LANGUAGES, t.options.language)} placeholder={t.choose} />
      </Field>
      <Field label={t.fields.ethnicity} htmlFor="ethnicity" {...opt}>
        <TextInput id="ethnicity" value={answers.ethnicity} onChange={(v) => set({ ethnicity: v })} maxLength={TEXT_LIMITS.ethnicity} />
      </Field>
    </div>
  );
}

export function HouseholdStep({ t, answers, set, invalid }: StepProps) {
  const sizes = Array.from({ length: MAX_HOUSEHOLD_SIZE }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
  return (
    <div className="space-y-6">
      <Field label={t.fields.householdSize} help={t.fields.householdHelp} htmlFor="size" required requiredLabel={t.required} error={invalid("householdSize")}>
        <SelectInput
          id="size"
          value={answers.householdSize ? String(answers.householdSize) : undefined}
          onChange={(v) => set({ householdSize: v ? Number(v) : undefined })}
          options={sizes}
          placeholder={t.choose}
        />
      </Field>
      <YesNo label={t.fields.hasDependents} value={answers.hasDependents} onChange={(v) => set({ hasDependents: v })} yes={t.yes} no={t.no} required requiredLabel={t.required} invalid={invalid("hasDependents")} />
      <YesNo label={t.fields.isVeteran} value={answers.isVeteran} onChange={(v) => set({ isVeteran: v })} yes={t.yes} no={t.no} required requiredLabel={t.required} invalid={invalid("isVeteran")} />
      <YesNo label={t.fields.hasDisability} value={answers.hasDisability} onChange={(v) => set({ hasDisability: v })} yes={t.yes} no={t.no} required requiredLabel={t.required} invalid={invalid("hasDisability")} />
    </div>
  );
}

export function IncomeStep({ t, answers, set, invalid, incomeText, setIncomeText }: StepProps & { incomeText: string; setIncomeText: (v: string) => void }) {
  return (
    <div className={cn("space-y-6", invalid("income") && "rounded-xl p-1 ring-2 ring-destructive/60")}>
      <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-base", answers.noIncome ? "border-primary bg-primary/15" : "border-input bg-input/30")}>
        <input type="checkbox" checked={!!answers.noIncome} onChange={(e) => set({ noIncome: e.target.checked })} className="size-5 accent-[var(--color-primary)]" />
        {t.fields.noIncome}
      </label>
      {!answers.noIncome && (
        <>
          <Field label={t.fields.incomeAmount} help={t.fields.incomeHelp} htmlFor="income" required requiredLabel={t.required}>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
              <input
                id="income"
                inputMode="decimal"
                value={incomeText}
                onChange={(e) => setIncomeText(e.target.value)}
                maxLength={14}
                className={cn(inputClass, "pl-8")}
              />
            </div>
          </Field>
          <ChoiceCards
            name="incomePeriod"
            label={t.fields.incomePeriod}
            options={[
              { value: "month", label: t.fields.perMonth },
              { value: "year", label: t.fields.perYear },
            ]}
            value={answers.incomePeriod}
            onChange={(v) => set({ incomePeriod: v })}
            required
            requiredLabel={t.required}
          />
        </>
      )}
    </div>
  );
}

export function HousingStep({ t, answers, set, invalid }: StepProps) {
  return (
    <ChoiceCards
      name="housing"
      label={t.fields.housingStatus}
      options={opts(HOUSING_STATUSES, t.options.housing)}
      value={answers.housingStatus}
      onChange={(v) => set({ housingStatus: v })}
      required
      requiredLabel={t.required}
      invalid={invalid("housingStatus")}
    />
  );
}

export function NeedsStep({
  t,
  answers,
  set,
  invalid,
  programs,
  token,
  documents,
}: StepProps & { programs: PublicProgram[] | undefined; token: string | null; documents: ApplicantDocument[] }) {
  return (
    <div className="space-y-8">
      <CheckboxCards label={`${t.fields.needs} (${t.optional})`} options={opts(NEEDS, t.options.needs)} values={answers.needs ?? []} onChange={(v) => set({ needs: v })} />
      <ChoiceCards name="urgency" label={t.fields.urgency} options={opts(URGENCY_LEVELS, t.options.urgency)} value={answers.urgency} onChange={(v) => set({ urgency: v })} required requiredLabel={t.required} invalid={invalid("urgency")} />
      {programs === undefined ? (
        <p className="text-muted-foreground">{t.loading}</p>
      ) : (
        <CheckboxCards
          label={t.fields.programs}
          help={t.fields.programsHelp}
          options={programs.map((p) => ({
            value: p._id,
            label: p.name,
            note: [t.options.category[p.category] ?? p.category, p.isFull ? t.fields.programFull : null].filter(Boolean).join(" · "),
          }))}
          values={answers.programIds ?? []}
          onChange={(v) => set({ programIds: v })}
          max={MAX_PROGRAMS_PER_APPLICATION}
          required
          requiredLabel={t.required}
          invalid={invalid("programIds")}
        />
      )}
      <Field label={t.fields.statement} help={t.fields.statementHelp} htmlFor="statement">
        <textarea
          id="statement"
          value={answers.statement ?? ""}
          onChange={(e) => set({ statement: e.target.value })}
          maxLength={TEXT_LIMITS.statement}
          rows={5}
          className={cn(inputClass, "h-auto py-3")}
        />
      </Field>
      <Field label={t.fields.referralSource} htmlFor="referral" optionalLabel={t.optional}>
        <SelectInput id="referral" value={answers.referralSource} onChange={(v) => set({ referralSource: v || undefined })} options={opts(REFERRAL_SOURCES, t.options.referral)} placeholder={t.choose} />
      </Field>
      {token && <DocumentUploader token={token} documents={documents} t={t} canRemove />}
    </div>
  );
}

function money(amount: number, lang: Lang) {
  return new Intl.NumberFormat(lang === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

export function ReviewStep({
  t,
  lang,
  answers,
  set,
  programs,
  documentCount,
  goTo,
  consentText,
  consentAccepted,
  setConsentAccepted,
  consentInvalid,
}: StepProps & {
  programs: PublicProgram[] | undefined;
  documentCount: number;
  goTo: (step: number) => void;
  consentText: string | undefined;
  consentAccepted: boolean;
  setConsentAccepted: (v: boolean) => void;
  consentInvalid: boolean;
}) {
  const none = <span className="text-muted-foreground">{t.review.notAnswered}</span>;
  const yn = (v: boolean | undefined) => (v === undefined ? none : v ? t.yes : t.no);
  const programNames = (answers.programIds ?? []).map((id) => programs?.find((p) => p._id === id)?.name).filter(Boolean);
  const income = answers.noIncome
    ? t.review.noIncome
    : typeof answers.incomeAmount === "number"
      ? t.review.income(money(answers.incomeAmount, lang), answers.incomePeriod === "month" ? t.fields.perMonth : t.fields.perYear)
      : none;

  const sections: { step: number; title: string; rows: [string, React.ReactNode][] }[] = [
    {
      step: 1,
      title: t.steps.about,
      rows: [
        [t.fields.firstName, answers.firstName || none],
        [t.fields.lastName, answers.lastName || none],
        [t.fields.dateOfBirth, answers.dateOfBirth || none],
        [t.fields.phone, answers.phone || none],
        [t.fields.email, answers.email || none],
        [t.fields.zipCode, answers.zipCode || none],
      ],
    },
    {
      step: 2,
      title: t.steps.household,
      rows: [
        [t.fields.householdSize, answers.householdSize ? t.review.people(answers.householdSize) : none],
        [t.fields.hasDependents, yn(answers.hasDependents)],
        [t.fields.isVeteran, yn(answers.isVeteran)],
        [t.fields.hasDisability, yn(answers.hasDisability)],
      ],
    },
    { step: 3, title: t.steps.income, rows: [[t.fields.incomeAmount, income]] },
    { step: 4, title: t.steps.housing, rows: [[t.fields.housingStatus, answers.housingStatus ? t.options.housing[answers.housingStatus] : none]] },
    {
      step: 5,
      title: t.steps.needs,
      rows: [
        [t.fields.urgency, answers.urgency ? t.options.urgency[answers.urgency] : none],
        [t.fields.programs, programNames.length ? programNames.join(", ") : none],
        [t.documents.title, t.review.files(documentCount)],
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">{t.review.title}</h2>
      {sections.map((s) => (
        <section key={s.step} className="rounded-xl border border-border p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="font-semibold">{s.title}</h3>
            <button type="button" onClick={() => goTo(s.step)} className="h-11 rounded-lg px-3 text-base font-medium text-primary underline underline-offset-4">
              {t.edit}
            </button>
          </div>
          <dl className="space-y-1.5 text-base">
            {s.rows.map(([k, val]) => (
              <div key={k} className="grid gap-0.5 sm:grid-cols-2">
                <dt className="text-sm text-muted-foreground">{k}</dt>
                <dd className="break-words">{val}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}

      <section className={cn("space-y-3 rounded-xl border p-4", consentInvalid ? "border-destructive" : "border-border")}>
        <h3 className="font-semibold">{t.review.consentTitle}</h3>
        <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-base leading-relaxed" tabIndex={0}>
          {consentText ?? t.loading}
        </div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-input px-4 py-3 text-base">
          <input type="checkbox" checked={consentAccepted} onChange={(e) => setConsentAccepted(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />
          {t.review.consentAgree} <span className="text-sm text-warning">({t.required})</span>
        </label>
      </section>

      {answers.email && (
        <label className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border border-input px-4 py-3 text-base">
          <input type="checkbox" checked={answers.emailUpdates === true} onChange={(e) => set({ emailUpdates: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]" />
          {t.review.emailUpdates}
        </label>
      )}
    </div>
  );
}
