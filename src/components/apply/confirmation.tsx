"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, CircleHelp, Copy, XCircle } from "lucide-react";
import { IntakeText, Lang } from "@/lib/i18n/intake";
import { ApplicantDocument, DocumentUploader } from "./document-uploader";
import { cn } from "@/lib/utils";

type Result = {
  programName: string;
  applied: boolean;
  status: "eligible" | "likely_eligible" | "not_eligible";
  reasonsEn: string[];
  reasonsEs: string[];
};

export function StatusPill({ status, t }: { status: Result["status"]; t: IntakeText }) {
  const Icon = status === "eligible" ? CheckCircle2 : status === "not_eligible" ? XCircle : CircleHelp;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium",
        status === "eligible" && "bg-success/15 text-success",
        status === "likely_eligible" && "bg-info/15 text-info",
        status === "not_eligible" && "bg-muted text-muted-foreground"
      )}
    >
      <Icon className="size-4" aria-hidden />
      {t.status[status]}
    </span>
  );
}

function ResultCard({ result, lang, t }: { result: Result; lang: Lang; t: IntakeText }) {
  const reasons = lang === "es" ? result.reasonsEs : result.reasonsEn;
  return (
    <li className="space-y-2 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{result.programName}</p>
        <StatusPill status={result.status} t={t} />
      </div>
      {reasons.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function Confirmation({
  lang,
  t,
  referenceNumber,
  results,
  token,
  canUpload,
  documents,
  embed,
}: {
  lang: Lang;
  t: IntakeText;
  referenceNumber: string;
  results: Result[];
  token: string;
  canUpload: boolean;
  documents: ApplicantDocument[];
  embed: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const applied = results.filter((r) => r.applied);
  const others = results.filter((r) => !r.applied);

  return (
    <div className="space-y-8">
      <section className="space-y-4 rounded-2xl border border-success/40 bg-success/10 p-5">
        <CheckCircle2 className="size-10 text-success" aria-hidden />
        <h1 className="text-2xl font-bold">{t.confirm.title}</h1>
        <p className="text-base">{t.confirm.body}</p>
        <div className="rounded-xl bg-background/60 p-4">
          <p className="text-sm text-muted-foreground">{t.confirm.reference}</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <p className="font-mono text-2xl font-bold tracking-wider">{referenceNumber}</p>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(referenceNumber).then(() => setCopied(true), () => setCopied(false));
              }}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-input px-4 text-sm font-medium"
            >
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? t.confirm.copied : t.confirm.copy}
            </button>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">{t.confirm.referenceHelp}</p>
        </div>
      </section>

      {canUpload && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t.confirm.moreInfoTitle}</h2>
          <p>{t.confirm.moreInfoBody}</p>
          <DocumentUploader token={token} documents={documents} t={t} canRemove={false} />
        </section>
      )}

      {applied.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t.confirm.applied}</h2>
          <ul className="space-y-3">
            {applied.map((r, i) => (
              <ResultCard key={i} result={r} lang={lang} t={t} />
            ))}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">{t.confirm.mayQualify}</h2>
          <p className="text-sm text-muted-foreground">{t.confirm.mayQualifyHelp}</p>
          <ul className="space-y-3">
            {others.map((r, i) => (
              <ResultCard key={i} result={r} lang={lang} t={t} />
            ))}
          </ul>
        </section>
      )}

      {results.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {t.confirm.resultNote} {t.fplNote}
        </p>
      )}

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">{t.confirm.whatsNext}</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>{t.confirm.next1}</li>
          <li>{t.confirm.next2}</li>
          <li>{t.confirm.next3}</li>
        </ol>
      </section>

      <Link
        href={`/apply?lang=${lang}${embed ? "&embed=1" : ""}`}
        className="inline-flex h-12 items-center rounded-xl border border-input px-5 font-medium"
      >
        {t.confirm.startNew}
      </Link>
    </div>
  );
}
