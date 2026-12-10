"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { Check, Copy, Mail } from "lucide-react";
import { errorMessage, IntakeText } from "@/lib/i18n/intake";
import { inputClass } from "./fields";

/** The private resume link, with copy and email buttons. */
export function SaveLaterPanel({
  token,
  t,
  defaultEmail,
  onClose,
}: {
  token: string;
  t: IntakeText;
  defaultEmail?: string;
  onClose: () => void;
}) {
  const sendLink = useMutation(api.publicIntake.sendResumeLink);
  const [link] = useState(() => (typeof window === "undefined" ? "" : `${window.location.origin}/apply/resume/${token}`));
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState(defaultEmail ?? "");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus("sending");
    try {
      await sendLink({ token, email: email.trim() });
      setStatus("sent");
    } catch (err) {
      setError(errorMessage(t, err).message);
      setStatus("idle");
    }
  }

  return (
    <section aria-labelledby="save-later-title" className="space-y-4 rounded-2xl border border-primary/50 bg-primary/5 p-4">
      <h2 id="save-later-title" className="text-lg font-semibold">
        {t.saveLater.title}
      </h2>
      <p className="text-sm text-muted-foreground">{t.saveLater.body}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input readOnly value={link} aria-label={t.saveLater.title} className={`${inputClass} font-mono text-sm`} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-medium text-primary-foreground"
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? t.saveLater.copied : t.saveLater.copy}
        </button>
      </div>
      <form onSubmit={send} className="space-y-2">
        <label htmlFor="resume-email" className="block text-sm font-medium">
          {t.saveLater.emailLabel}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="resume-email"
            type="email"
            autoComplete="email"
            value={email}
            maxLength={254}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
          <button
            type="submit"
            disabled={status === "sending" || !email.trim()}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl border border-input bg-input/30 px-5 font-medium disabled:opacity-50"
          >
            <Mail className="size-4" aria-hidden />
            {t.saveLater.send}
          </button>
        </div>
        {status === "sent" && <p className="text-sm text-success">{t.saveLater.sent}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
      <button type="button" onClick={onClose} className="text-sm underline underline-offset-4">
        {t.saveLater.close}
      </button>
    </section>
  );
}
