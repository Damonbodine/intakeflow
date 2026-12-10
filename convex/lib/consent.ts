// The consent text applicants agree to on the public form. Staff can publish
// new versions (Admins, on the Consent page); this default is version 1 until
// they do.

import { QueryCtx, MutationCtx } from "../_generated/server";

export const DEFAULT_CONSENT = {
  version: 1,
  textEn: [
    "By sending this application, I agree that:",
    "1. The answers I gave are true to the best of my knowledge.",
    "2. Staff may use my answers to decide which programs can help me and to contact me about my application.",
    "3. My information is kept private. Staff only share it with partner agencies if I give my permission, or if the law requires it.",
    "4. I can ask to see or correct my information at any time.",
    "5. Saying no or leaving a question blank will not stop me from getting help in an emergency.",
  ].join("\n"),
  textEs: [
    "Al enviar esta solicitud, acepto que:",
    "1. Las respuestas que di son verdaderas, según mi mejor conocimiento.",
    "2. El personal puede usar mis respuestas para decidir qué programas me pueden ayudar y para comunicarse conmigo sobre mi solicitud.",
    "3. Mi información se mantiene en privado. El personal solo la comparte con agencias asociadas si yo doy permiso, o si la ley lo exige.",
    "4. Puedo pedir ver o corregir mi información en cualquier momento.",
    "5. Decir que no o dejar una pregunta en blanco no me impedirá recibir ayuda en una emergencia.",
  ].join("\n"),
  createdAt: 0,
};

export type ConsentText = { version: number; textEn: string; textEs: string; createdAt: number };

/** The newest published consent text, or the built-in default. */
export async function getCurrentConsent(ctx: QueryCtx | MutationCtx): Promise<ConsentText> {
  const latest = await ctx.db.query("consentVersions").withIndex("by_version").order("desc").first();
  if (!latest) return DEFAULT_CONSENT;
  return { version: latest.version, textEn: latest.textEn, textEs: latest.textEs, createdAt: latest.createdAt };
}

/** Any version by number, including the built-in default. */
export async function getConsentVersion(ctx: QueryCtx | MutationCtx, version: number): Promise<ConsentText | null> {
  const row = await ctx.db.query("consentVersions").withIndex("by_version", (q) => q.eq("version", version)).first();
  if (row) return { version: row.version, textEn: row.textEn, textEs: row.textEs, createdAt: row.createdAt };
  return version === DEFAULT_CONSENT.version ? DEFAULT_CONSENT : null;
}
