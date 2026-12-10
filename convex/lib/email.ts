// Shared email layer.
//
// Mutations call `queueApplicantEmail`, which records the message in the
// `outbox` table and schedules `emails.send`. Sending happens in that action,
// never inside the mutation, so a slow or failing provider can't block or roll
// back an application. With RESEND_API_KEY and EMAIL_FROM set in Convex the
// action sends through Resend's HTTP API; without them it marks the message
// "logged" so staff can still read it on the Outbox page.
//
// Privacy rule for every template here: no SSN, health, income, housing or
// program details in a subject or body. Only a reference number, a status in
// general words, and (for two kinds) a private link.

import { MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";

export type EmailKind = Doc<"outbox">["kind"];
export type Lang = "en" | "es";

export function siteUrl(): string {
  const raw = process.env.SITE_URL ?? "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function orgName(): string {
  const name = (process.env.ORG_NAME ?? "").trim();
  return name ? name.slice(0, 80) : "IntakeFlow";
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Hide resume links (they carry a secret) when showing or keeping a copy. */
export function redactResumeLinks(value: string): string {
  return value.replace(/\/apply\/resume\/[0-9a-f]{64}/g, "/apply/resume/[private-link-removed]");
}

type EmailBody = {
  lang: Lang;
  preheader: string;
  heading: string;
  intro: string;
  details?: { label: string; value: string }[];
  cta?: { label: string; url: string };
  outro?: string;
};

const FOOTER: Record<Lang, (org: string) => string> = {
  en: (org) => `Sent by ${org}. We never put private details in emails.`,
  es: (org) => `Enviado por ${org}. Nunca ponemos datos privados en los correos.`,
};

// Every value passed in is plain text; this function escapes it all.
export function renderEmail(body: EmailBody): { html: string; text: string } {
  const e = escapeHtml;
  const org = orgName();
  const detailRows = (body.details ?? [])
    .map(
      (d) =>
        `<tr><td style="padding:6px 0;color:#6b7280;font-size:13px;width:140px;vertical-align:top">${e(d.label)}</td>` +
        `<td style="padding:6px 0;color:#111827;font-size:15px;font-weight:600">${e(d.value)}</td></tr>`
    )
    .join("");
  const cta = body.cta
    ? `<p style="margin:28px 0 8px"><a href="${e(body.cta.url)}" style="display:inline-block;background:#0e7490;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 24px;border-radius:10px">${e(body.cta.label)}</a></p>`
    : "";

  const html = `<!doctype html><html lang="${body.lang}"><body style="margin:0;background:#f4f4f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${e(body.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td>
<p style="margin:0 0 20px;font-size:13px;font-weight:600;color:#0e7490;letter-spacing:.04em;text-transform:uppercase">${e(org)}</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111827">${e(body.heading)}</h1>
<p style="margin:0 0 20px;font-size:16px;line-height:1.6;color:#374151">${e(body.intro)}</p>
${detailRows ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-top:1px solid #eee;border-bottom:1px solid #eee;padding:8px 0">${detailRows}</table>` : ""}
${cta}
${body.outro ? `<p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#6b7280">${e(body.outro)}</p>` : ""}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:#9ca3af">${e(FOOTER[body.lang](org))}</p>
</td></tr></table></body></html>`;

  const text = [
    body.heading,
    "",
    body.intro,
    "",
    ...(body.details ?? []).map((d) => `${d.label}: ${d.value}`),
    ...(body.cta ? ["", `${body.cta.label}: ${body.cta.url}`] : []),
    ...(body.outro ? ["", body.outro] : []),
    "",
    FOOTER[body.lang](org),
  ].join("\n");

  return { html, text };
}

export async function enqueueEmail(
  ctx: MutationCtx,
  message: {
    kind: EmailKind;
    to: string;
    language: Lang;
    subject: string;
    html: string;
    text: string;
    applicationId?: Id<"applications">;
    clientId?: Id<"clients">;
  }
): Promise<Id<"outbox">> {
  const id = await ctx.db.insert("outbox", { ...message, status: "queued", attempts: 0 });
  await ctx.scheduler.runAfter(0, internal.emails.send, { id });
  return id;
}
