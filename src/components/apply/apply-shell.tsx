"use client";

import Link from "next/link";
import { ClipboardList, Languages, Phone } from "lucide-react";
import { intakeText, Lang } from "@/lib/i18n/intake";

/** Page frame for the public form: language switch, crisis line, privacy note. */
export function ApplyShell({
  lang,
  onLangChange,
  embed,
  children,
}: {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  embed: boolean;
  children: React.ReactNode;
}) {
  const t = intakeText[lang];
  const other: Lang = lang === "en" ? "es" : "en";
  return (
    <div lang={lang} className="min-h-screen bg-background text-foreground">
      <header className={embed ? "px-4 pt-4" : "border-b border-border bg-card/60"}>
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          {embed ? (
            <span />
          ) : (
            <div className="flex items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ClipboardList className="size-5" aria-hidden />
              </span>
              <span className="text-lg font-semibold">{t.orgTagline}</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => onLangChange(other)}
            lang={other}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-primary/60 bg-primary/10 px-4 text-base font-medium hover:bg-primary/20"
          >
            <Languages className="size-5" aria-hidden />
            {t.switchLanguage}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-16 pt-4">
        <p role="note" className="mb-4 flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <Phone className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t.crisis}
        </p>
        {children}
        <p className="mt-10 text-center text-sm text-muted-foreground">{t.privacyNote}</p>
        {!embed && (
          <p className="mt-2 text-center text-sm">
            <Link href="/sign-in" className="text-muted-foreground underline underline-offset-4">
              {t.staffSignIn}
            </Link>
          </p>
        )}
      </main>
    </div>
  );
}
