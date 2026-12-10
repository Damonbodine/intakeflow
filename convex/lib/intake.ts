// Building blocks for the public application form: input hygiene, resume
// tokens, abuse limits and the audit-log helper.

import { ConvexError } from "convex/values";
import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc } from "../_generated/dataModel";
import {
  DraftAnswers,
  GENDERS,
  HOUSING_STATUSES,
  INCOME_PERIODS,
  LANGUAGES,
  MAX_ANNUAL_INCOME,
  MAX_HOUSEHOLD_SIZE,
  MAX_PROGRAMS_PER_APPLICATION,
  NEEDS,
  REFERRAL_SOURCES,
  TEXT_LIMITS,
  URGENCY_LEVELS,
} from "./intakeAnswers";

export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const DRAFT_LIFETIME_MS = 30 * DAY;

// ─── Errors ────────────────────────────────────────────────────────────────

/** A user-facing error: its data reaches the browser even in production. */
export function userError(code: string, message: string) {
  return new ConvexError({ code, message });
}

// ─── Input hygiene ─────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[a-z]{2,}$/i;

export function isValidEmail(email: string): boolean {
  return email.length >= 6 && email.length <= 254 && EMAIL_RE.test(email);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Strip control characters and collapse whitespace. */
export function cleanText(raw: string, max: number, multiline = false): string {
  const noControl = multiline ? raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "") : raw.replace(/[\u0000-\u001f\u007f]/g, " ");
  const collapsed = multiline ? noControl.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : noControl.replace(/\s+/g, " ");
  return collapsed.trim().slice(0, max);
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
  return value !== undefined && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

/**
 * Clean a partial set of answers from the browser. Text far over its limit is
 * rejected outright (the form never sends it), text a little over is cut to
 * the limit, and unknown choices are dropped.
 */
export function cleanDraftAnswers(raw: DraftAnswers): DraftAnswers {
  for (const [key, max] of Object.entries(TEXT_LIMITS)) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === "string" && value.length > max + 100) {
      throw userError("TOO_LONG", "Some of your answers are too long.");
    }
  }
  if ((raw.needs?.length ?? 0) > NEEDS.length || (raw.programIds?.length ?? 0) > 20) {
    throw userError("INVALID", "Something in the form doesn't look right.");
  }
  if ((raw.programIds ?? []).some((id) => id.length > 64)) {
    throw userError("INVALID", "Something in the form doesn't look right.");
  }

  const text = (key: keyof typeof TEXT_LIMITS, multiline = false) => {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value !== "string") return undefined;
    const cleaned = cleanText(value, TEXT_LIMITS[key], multiline);
    return cleaned === "" ? undefined : cleaned;
  };

  const out: DraftAnswers = {
    firstName: text("firstName"),
    lastName: text("lastName"),
    dateOfBirth: text("dateOfBirth"),
    gender: pick(raw.gender, GENDERS),
    ethnicity: text("ethnicity"),
    primaryLanguage: text("primaryLanguage"),
    phone: text("phone"),
    email: raw.email !== undefined ? text("email")?.toLowerCase() : undefined,
    address: text("address"),
    city: text("city"),
    state: text("state"),
    zipCode: text("zipCode"),
    county: text("county"),
    householdSize:
      typeof raw.householdSize === "number" && Number.isInteger(raw.householdSize) && raw.householdSize >= 1 && raw.householdSize <= MAX_HOUSEHOLD_SIZE
        ? raw.householdSize
        : undefined,
    hasDependents: typeof raw.hasDependents === "boolean" ? raw.hasDependents : undefined,
    isVeteran: typeof raw.isVeteran === "boolean" ? raw.isVeteran : undefined,
    hasDisability: typeof raw.hasDisability === "boolean" ? raw.hasDisability : undefined,
    noIncome: typeof raw.noIncome === "boolean" ? raw.noIncome : undefined,
    incomeAmount:
      typeof raw.incomeAmount === "number" && Number.isFinite(raw.incomeAmount) && raw.incomeAmount >= 0 && raw.incomeAmount <= MAX_ANNUAL_INCOME
        ? Math.round(raw.incomeAmount * 100) / 100
        : undefined,
    incomePeriod: pick(raw.incomePeriod, INCOME_PERIODS),
    housingStatus: pick(raw.housingStatus, HOUSING_STATUSES),
    needs: raw.needs ? Array.from(new Set(raw.needs.filter((n) => (NEEDS as readonly string[]).includes(n)))) : undefined,
    statement: text("statement", true),
    urgency: pick(raw.urgency, URGENCY_LEVELS),
    referralSource: pick(raw.referralSource, REFERRAL_SOURCES),
    programIds: raw.programIds ? Array.from(new Set(raw.programIds)).slice(0, MAX_PROGRAMS_PER_APPLICATION) : undefined,
    emailUpdates: typeof raw.emailUpdates === "boolean" ? raw.emailUpdates : undefined,
  };
  if (out.primaryLanguage && !(LANGUAGES as readonly string[]).includes(out.primaryLanguage)) {
    // Free text "other language" is allowed, kept short.
    out.primaryLanguage = out.primaryLanguage.slice(0, TEXT_LIMITS.primaryLanguage);
  }
  // Drop undefined keys so the stored object stays small.
  for (const key of Object.keys(out) as (keyof DraftAnswers)[]) {
    if (out[key] === undefined) delete out[key];
  }
  return out;
}

export function isValidZip(zip: string | undefined): boolean {
  return !!zip && /^\d{5}(-\d{4})?$/.test(zip);
}

export function isValidPhone(phone: string | undefined): boolean {
  if (!phone) return false;
  const digits = phone.replace(/\D/g, "");
  return phone.length <= 30 && /^[0-9+().\-\s]+$/.test(phone) && digits.length >= 7 && digits.length <= 15;
}

// ─── Secrets ───────────────────────────────────────────────────────────────

/** 256 random bits as 64 hex characters, from the platform's CSPRNG. */
export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isWellFormedToken(token: string): boolean {
  return /^[0-9a-f]{64}$/.test(token);
}

/** SHA-256 of the token, hex. Only the hash is stored. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// No 0/O or 1/I/L, so it reads well over the phone.
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A random, non-sequential reference like "IF-7KQ2-M9XD". */
export function generateReferenceNumber(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
  return `IF-${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** The live draft for a token, or null for a malformed, unknown or expired token. */
export async function findDraftByToken(
  ctx: QueryCtx | MutationCtx,
  token: string
): Promise<Doc<"applicationDrafts"> | null> {
  if (typeof token !== "string" || !isWellFormedToken(token)) return null;
  const tokenHash = await hashToken(token);
  const draft = await ctx.db
    .query("applicationDrafts")
    .withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (!draft || draft.expiresAt <= Date.now()) return null;
  return draft;
}

// ─── Abuse limits ──────────────────────────────────────────────────────────

/**
 * Fixed-window counter. Throws a user-facing error once `limit` is reached in
 * the window. Mutations are transactions, so a request that fails for any
 * other reason rolls the count back too.
 */
export async function hitRateLimit(
  ctx: MutationCtx,
  key: string,
  limit: number,
  windowMs: number,
  message: string
): Promise<void> {
  const now = Date.now();
  const row = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();
  if (!row) {
    await ctx.db.insert("rateLimits", { key, windowStart: now, count: 1 });
    return;
  }
  if (row.windowStart + windowMs <= now) {
    await ctx.db.patch(row._id, { windowStart: now, count: 1 });
    return;
  }
  if (row.count >= limit) throw userError("RATE_LIMITED", message);
  await ctx.db.patch(row._id, { count: row.count + 1 });
}

// ─── Audit log ─────────────────────────────────────────────────────────────

type AuditAction = Doc<"auditLogs">["action"];

/**
 * Record an audit entry. Pass the staff user, or null with an actorLabel for
 * someone without an account (the public form).
 */
export async function logAudit(
  ctx: MutationCtx,
  entry: {
    user: Doc<"users"> | null;
    actorLabel?: string;
    action: AuditAction;
    entityType: string;
    entityId: string;
    details?: string;
    previousValue?: string;
  }
): Promise<void> {
  await ctx.db.insert("auditLogs", {
    userId: entry.user?._id,
    actorLabel: entry.user ? undefined : (entry.actorLabel ?? "Public"),
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    details: entry.details,
    previousValue: entry.previousValue,
    createdAt: Date.now(),
  });
}
