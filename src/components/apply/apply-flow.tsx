"use client";

// The public application form. One component for /apply, /apply/[programId]
// and /apply/resume/[token]: after step 1 the URL is swapped to the resume
// link without a reload, so the form stays on screen.

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Loader2, Save } from "lucide-react";
import { DraftAnswers } from "@convex/lib/intakeAnswers";
import { errorMessage, intakeText, Lang } from "@/lib/i18n/intake";
import { ApplyShell } from "./apply-shell";
import { AboutStep, HouseholdStep, HousingStep, IncomeStep, NeedsStep, ReviewStep, STEP_OF_FIELD } from "./apply-steps";
import { Confirmation } from "./confirmation";
import { SaveLaterPanel } from "./save-later";
import { cn } from "@/lib/utils";

const LAST_STEP = 6;
const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[a-z]{2,}$/i;

function validPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return /^[0-9+().\-\s]+$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

function validDob(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && ms <= Date.now() && ms > Date.now() - 120 * 366 * 86_400_000;
}

/** Fields still missing on one step. Mirrors the server check in convex/publicIntake.ts. */
function missingOnStep(step: number, a: DraftAnswers): string[] {
  const m: string[] = [];
  if (step === 1) {
    if (!a.firstName?.trim()) m.push("firstName");
    if (!a.lastName?.trim()) m.push("lastName");
    if (!validDob(a.dateOfBirth)) m.push("dateOfBirth");
    const phone = a.phone?.trim();
    const email = a.email?.trim();
    if (!phone && !email) m.push("contact");
    if (phone && !validPhone(phone)) m.push("phone");
    if (email && !EMAIL_RE.test(email)) m.push("email");
    if (!/^\d{5}(-\d{4})?$/.test(a.zipCode?.trim() ?? "")) m.push("zipCode");
  }
  if (step === 2) {
    if (!a.householdSize) m.push("householdSize");
    if (a.hasDependents === undefined) m.push("hasDependents");
    if (a.isVeteran === undefined) m.push("isVeteran");
    if (a.hasDisability === undefined) m.push("hasDisability");
  }
  if (step === 3 && !a.noIncome && (typeof a.incomeAmount !== "number" || !a.incomePeriod)) m.push("income");
  if (step === 4 && !a.housingStatus) m.push("housingStatus");
  if (step === 5) {
    if (!a.urgency) m.push("urgency");
    if (!(a.programIds ?? []).length) m.push("programIds");
  }
  return m;
}

function parseMoney(text: string): number | undefined {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function scrollTop() {
  if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
}

export function ApplyFlow({
  initialToken,
  programId,
  embed,
  initialLang,
}: {
  initialToken?: string;
  programId?: string;
  embed: boolean;
  initialLang: Lang;
}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [token, setToken] = useState<string | null>(initialToken ?? null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [answers, setAnswers] = useState<DraftAnswers>({});
  const [incomeText, setIncomeText] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [showSaveLater, setShowSaveLater] = useState(false);

  const t = intakeText[lang];
  const draft = useQuery(api.publicIntake.getDraft, token ? { token } : "skip");
  const programs = useQuery(api.publicIntake.listPrograms);
  const program = useQuery(api.publicIntake.getProgram, programId ? { programId } : "skip");
  const consent = useQuery(api.publicIntake.getConsent);
  const startDraft = useMutation(api.publicIntake.startDraft);
  const saveDraft = useMutation(api.publicIntake.saveDraft);
  const submit = useMutation(api.publicIntake.submit);

  // Load a resumed draft into the form once, while rendering (no effect needed).
  if (token && draft && loadedFor !== token) {
    setLoadedFor(token);
    setLang(draft.language);
    if (draft.status === "draft") {
      setAnswers(draft.answers);
      setStep(Math.min(Math.max(draft.step, 1), LAST_STEP));
      setIncomeText(typeof draft.answers.incomeAmount === "number" ? String(draft.answers.incomeAmount) : "");
    }
  }

  const set = (patch: Partial<DraftAnswers>) => {
    setAnswers((prev) => ({ ...prev, ...patch }));
    if (invalidFields.length) setInvalidFields((prev) => prev.filter((f) => !(f in patch)));
  };
  const invalid = (field: string) => invalidFields.includes(field);

  function cleanedAnswers(): DraftAnswers {
    const a: DraftAnswers = { ...answers, incomeAmount: answers.noIncome ? undefined : parseMoney(incomeText) };
    for (const key of Object.keys(a) as (keyof DraftAnswers)[]) {
      const value = a[key];
      if (typeof value === "string") (a as Record<string, unknown>)[key] = value.trim() || undefined;
    }
    if (!a.email) a.emailUpdates = undefined;
    return a;
  }

  function showErrors(fields: string[], message?: string) {
    setInvalidFields(fields);
    const labels = fields.map((f) => t.missing[f] ?? f);
    setError(message ?? `${t.fixThese} ${labels.join(", ")}`);
    scrollTop();
  }

  async function persist(nextStep: number, a: DraftAnswers): Promise<string | null> {
    let current = token;
    if (!current) {
      const programIds = a.programIds?.length ? a.programIds : program ? [program._id] : undefined;
      const res = await startDraft({ language: lang, programId, answers: { ...a, programIds }, website: honeypot || undefined });
      current = res.token;
      setLoadedFor(current);
      setToken(current);
      if (programIds) setAnswers((prev) => ({ ...prev, programIds }));
      const params = new URLSearchParams();
      if (embed) params.set("embed", "1");
      params.set("lang", lang);
      window.history.replaceState(null, "", `/apply/resume/${current}?${params.toString()}`);
      a = { ...a, programIds };
    }
    await saveDraft({ token: current, answers: a, step: nextStep, language: lang });
    setSavedAt(Date.now());
    return current;
  }

  async function goTo(nextStep: number, validate: boolean) {
    const a = cleanedAnswers();
    if (validate) {
      const missing = missingOnStep(step, a);
      if (missing.length) return showErrors(missing);
    }
    setBusy(true);
    setError(null);
    try {
      await persist(nextStep, a);
      setInvalidFields([]);
      setStep(nextStep);
      scrollTop();
    } catch (err) {
      setError(errorMessage(t, err).message);
      scrollTop();
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit() {
    const a = cleanedAnswers();
    for (let s = 1; s <= 5; s++) {
      const missing = missingOnStep(s, a);
      if (missing.length) {
        setStep(s);
        return showErrors(missing);
      }
    }
    if (!consentAccepted) return showErrors(["consent"], t.errors.CONSENT_REQUIRED);
    if (!consent) return;
    setBusy(true);
    setError(null);
    try {
      const current = await persist(LAST_STEP, a);
      if (!current) return;
      await submit({ token: current, consentVersion: consent.version, consentAccepted, website: honeypot || undefined });
      scrollTop();
    } catch (err) {
      const { message, fields } = errorMessage(t, err);
      if (fields.length) {
        const first = Math.min(...fields.map((f) => STEP_OF_FIELD[f] ?? LAST_STEP));
        setStep(first);
        showErrors(fields, message);
      } else {
        if ((err as { data?: { code?: string } })?.data?.code === "CONSENT_CHANGED") setConsentAccepted(false);
        setError(message);
        scrollTop();
      }
    } finally {
      setBusy(false);
    }
  }

  const shell = (children: React.ReactNode) => (
    <ApplyShell lang={lang} onLangChange={setLang} embed={embed}>
      {children}
    </ApplyShell>
  );

  // ─── Screens other than the form ──────────────────────────────────────────

  if (token && draft === undefined) {
    return shell(
      <p className="flex items-center gap-2 py-16 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-hidden /> {t.loading}
      </p>
    );
  }
  if (token && draft === null) {
    return shell(
      <div className="space-y-4 py-8">
        <h1 className="text-2xl font-bold">{t.expired.title}</h1>
        <p>{t.expired.body}</p>
        <Link href={`/apply?lang=${lang}${embed ? "&embed=1" : ""}`} className="inline-flex h-12 items-center rounded-xl bg-primary px-5 font-medium text-primary-foreground">
          {t.expired.start}
        </Link>
      </div>
    );
  }
  if (token && draft?.status === "submitted") {
    return shell(
      <Confirmation
        lang={lang}
        t={t}
        referenceNumber={draft.referenceNumber}
        results={draft.results}
        token={token}
        canUpload={draft.canUpload}
        documents={draft.documents}
        embed={embed}
      />
    );
  }

  // ─── The form ─────────────────────────────────────────────────────────────

  const documents = draft?.status === "draft" ? draft.documents : [];
  const stepNames = [t.steps.about, t.steps.household, t.steps.income, t.steps.housing, t.steps.needs, t.steps.review];
  const stepProps = { t, lang, answers, set, invalid };

  return shell(
    <div className="space-y-6">
      {step === 1 && !token && (
        <section className="space-y-2">
          <h1 className="text-2xl font-bold">{t.intro.title}</h1>
          <p className="text-base">{t.intro.body}</p>
          {programId && program && <p className="font-medium">{t.intro.forProgram(program.name)}</p>}
          {programId && program === null && <p className="text-warning">{t.intro.programNotFound}</p>}
        </section>
      )}

      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-medium">{t.stepOf(step, LAST_STEP)}</span>
          <span className="text-muted-foreground" aria-live="polite">
            {busy ? t.saving : savedAt ? t.saved : ""}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={LAST_STEP}
          aria-valuenow={step}
          aria-label={t.stepOf(step, LAST_STEP)}
          className="h-3 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(step / LAST_STEP) * 100}%` }} />
        </div>
        <h2 className="pt-2 text-xl font-semibold">{stepNames[step - 1]}</h2>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-base">
          {error}
        </p>
      )}

      {/* Honeypot: hidden from people and screen readers, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
        <label htmlFor="website">Website</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (step < LAST_STEP) void goTo(step + 1, true);
          else void onSubmit();
        }}
        className="space-y-8"
        noValidate
      >
        {step === 1 && <AboutStep {...stepProps} />}
        {step === 2 && <HouseholdStep {...stepProps} />}
        {step === 3 && <IncomeStep {...stepProps} incomeText={incomeText} setIncomeText={setIncomeText} />}
        {step === 4 && <HousingStep {...stepProps} />}
        {step === 5 && <NeedsStep {...stepProps} programs={programs} token={token} documents={documents} />}
        {step === 6 && (
          <ReviewStep
            {...stepProps}
            programs={programs}
            documentCount={documents.length}
            goTo={(s) => {
              setError(null);
              setStep(s);
              scrollTop();
            }}
            consentText={consent ? (lang === "es" ? consent.textEs : consent.textEn) : undefined}
            consentAccepted={consentAccepted}
            setConsentAccepted={(v) => {
              setConsentAccepted(v);
              setInvalidFields((prev) => prev.filter((f) => f !== "consent"));
            }}
            consentInvalid={invalid("consent")}
          />
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {step > 1 ? (
            <button type="button" disabled={busy} onClick={() => void goTo(step - 1, false)} className="h-12 rounded-xl border border-input px-6 text-base font-medium disabled:opacity-60">
              {t.back}
            </button>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={busy || (step === LAST_STEP && !consent)}
            className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-foreground disabled:opacity-60", step === LAST_STEP && "sm:min-w-56")}
          >
            {busy && <Loader2 className="size-5 animate-spin" aria-hidden />}
            {step === LAST_STEP ? (busy ? t.review.submitting : t.review.submit) : t.next}
          </button>
        </div>
      </form>

      {token && (
        <div className="border-t border-border pt-6">
          {showSaveLater ? (
            <SaveLaterPanel token={token} t={t} defaultEmail={answers.email} onClose={() => setShowSaveLater(false)} />
          ) : (
            <button
              type="button"
              onClick={() => {
                setShowSaveLater(true);
                void goTo(step, false);
              }}
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-input px-5 text-base font-medium"
            >
              <Save className="size-5" aria-hidden />
              {t.saveLater.button}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
