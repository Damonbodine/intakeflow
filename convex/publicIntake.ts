// Public functions behind the /apply form. No account is needed, so every
// function here assumes the caller is a stranger:
//  - nothing about any client is returned, except an applicant's own draft to
//    whoever presents that draft's resume token;
//  - every input is length-bounded and cleaned, ids are normalized;
//  - every mutation is rate-limited per token, per email and overall;
//  - errors are ConvexErrors with a code the form translates.

import { internalMutation, mutation, query, MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { getCurrentConsent } from "./lib/consent";
import { checkUploadedFile, cleanDocumentType, cleanFileName, MAX_DOCUMENTS_PER_DRAFT } from "./lib/documents";
import { evaluateEligibility } from "./lib/eligibility";
import { factsFromAnswers, incomeLevelFor, isPublicProgram, rulesOf } from "./lib/facts";
import {
  cleanDraftAnswers,
  DAY,
  DRAFT_LIFETIME_MS,
  findDraftByToken,
  generateReferenceNumber,
  generateToken,
  hashToken,
  hitRateLimit,
  HOUR,
  isValidEmail,
  isValidPhone,
  isValidZip,
  logAudit,
  normalizeEmail,
  userError,
} from "./lib/intake";
import { annualIncomeFrom, draftAnswersValidator, DraftAnswers, parseIsoDate } from "./lib/intakeAnswers";
import { queueApplicantEmail, resumeUrl } from "./lib/applicantEmails";

const language = v.union(v.literal("en"), v.literal("es"));
const LAST_STEP = 6;
const PUBLIC_ACTOR = "Public application form";

const TOO_MANY = "Too many tries. Please wait a little and try again.";

// ─── Programs and consent (no client data) ────────────────────────────────

function publicProgram(p: Doc<"programs">) {
  return {
    _id: p._id,
    name: p.name,
    description: p.description.slice(0, 600),
    category: p.category,
    location: p.location,
    isFull: p.status === "Full",
  };
}

export const listPrograms = query({
  args: {},
  handler: async (ctx) => {
    const [active, full] = await Promise.all([
      ctx.db.query("programs").withIndex("by_status", (q) => q.eq("status", "Active")).take(200),
      ctx.db.query("programs").withIndex("by_status", (q) => q.eq("status", "Full")).take(200),
    ]);
    return [...active, ...full]
      .filter(isPublicProgram)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(publicProgram);
  },
});

export const getProgram = query({
  args: { programId: v.string() },
  handler: async (ctx, args) => {
    if (args.programId.length > 64) return null;
    const id = ctx.db.normalizeId("programs", args.programId);
    if (!id) return null;
    const program = await ctx.db.get(id);
    return program && isPublicProgram(program) ? publicProgram(program) : null;
  },
});

export const getConsent = query({
  args: {},
  handler: async (ctx) => {
    const c = await getCurrentConsent(ctx);
    return { version: c.version, textEn: c.textEn, textEs: c.textEs };
  },
});

// ─── Drafts ────────────────────────────────────────────────────────────────

async function publicProgramIdOrNull(ctx: MutationCtx, raw: string | undefined): Promise<Id<"programs"> | null> {
  if (!raw || raw.length > 64) return null;
  const id = ctx.db.normalizeId("programs", raw);
  if (!id) return null;
  const program = await ctx.db.get(id);
  return program && isPublicProgram(program) ? id : null;
}

/**
 * Start an application. Returns the resume token; it is shown to the
 * applicant once and only its hash is stored.
 */
export const startDraft = mutation({
  args: {
    language,
    programId: v.optional(v.string()),
    answers: draftAnswersValidator,
    // Honeypot: hidden from people, filled in by simple bots.
    website: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ token: string }> => {
    if (args.website) {
      // Look like success so the bot moves on; store nothing.
      return { token: generateToken() };
    }
    await hitRateLimit(ctx, "draft:start", 1000, HOUR, TOO_MANY);

    const preselected = await publicProgramIdOrNull(ctx, args.programId);
    const answers = cleanDraftAnswers(args.answers);
    if (preselected && !(answers.programIds ?? []).length) answers.programIds = [preselected];

    const token = generateToken();
    const now = Date.now();
    await ctx.db.insert("applicationDrafts", {
      tokenHash: await hashToken(token),
      status: "draft",
      language: args.language,
      step: 1,
      answers,
      preselectedProgramId: preselected ?? undefined,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + DRAFT_LIFETIME_MS,
    });
    return { token };
  },
});

async function documentsForDraft(ctx: QueryCtx, draftId: Id<"applicationDrafts">) {
  const docs = await ctx.db
    .query("applicationDocuments")
    .withIndex("by_draftId", (q) => q.eq("draftId", draftId))
    .take(50);
  return docs.map((d) => ({
    _id: d._id,
    fileName: d.fileName,
    documentType: d.documentType,
    size: d.size,
    verification: d.verification,
    createdAt: d.createdAt,
  }));
}

/** The caller's own draft, only for the matching resume token. */
export const getDraft = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    if (args.token.length > 100) return null;
    const draft = await findDraftByToken(ctx, args.token);
    if (!draft) return null;
    const documents = await documentsForDraft(ctx, draft._id);
    if (draft.status === "submitted") {
      return {
        status: "submitted" as const,
        language: draft.language,
        referenceNumber: draft.referenceNumber ?? "",
        results: draft.results ?? [],
        submittedAt: draft.submittedAt ?? draft.updatedAt,
        canUpload: !!draft.infoRequestedAt,
        documents,
        expiresAt: draft.expiresAt,
      };
    }
    return {
      status: "draft" as const,
      language: draft.language,
      step: draft.step,
      answers: draft.answers as DraftAnswers,
      preselectedProgramId: draft.preselectedProgramId ?? null,
      canUpload: true,
      documents,
      expiresAt: draft.expiresAt,
    };
  },
});

async function requireDraft(ctx: MutationCtx, token: string): Promise<Doc<"applicationDrafts">> {
  if (token.length > 100) throw userError("EXPIRED", "This link has expired or is not valid.");
  const draft = await findDraftByToken(ctx, token);
  if (!draft) throw userError("EXPIRED", "This link has expired or is not valid.");
  return draft;
}

export const saveDraft = mutation({
  args: { token: v.string(), answers: draftAnswersValidator, step: v.number(), language },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    const draft = await requireDraft(ctx, args.token);
    if (draft.status !== "draft") throw userError("ALREADY_SUBMITTED", "This application was already sent.");
    await hitRateLimit(ctx, `draft:save:${draft._id}`, 300, HOUR, TOO_MANY);
    const step = Number.isInteger(args.step) ? Math.min(Math.max(args.step, 1), LAST_STEP) : draft.step;
    const now = Date.now();
    await ctx.db.patch(draft._id, {
      answers: cleanDraftAnswers(args.answers),
      step,
      language: args.language,
      updatedAt: now,
      // Thirty days from the last save, so an emailed link keeps its promise.
      expiresAt: now + DRAFT_LIFETIME_MS,
    });
    return { ok: true };
  },
});

/** Email the applicant their resume link. Only to the address they type now. */
export const sendResumeLink = mutation({
  args: { token: v.string(), email: v.string() },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    const draft = await requireDraft(ctx, args.token);
    if (draft.status !== "draft") throw userError("ALREADY_SUBMITTED", "This application was already sent.");
    if (args.email.length > 254) throw userError("INVALID_EMAIL", "Please check the email address.");
    const email = normalizeEmail(args.email);
    if (!isValidEmail(email)) throw userError("INVALID_EMAIL", "Please check the email address.");

    await hitRateLimit(ctx, `resume:token:${draft._id}`, 3, HOUR, TOO_MANY);
    await hitRateLimit(ctx, `resume:email:${await hashToken(email)}`, 5, DAY, TOO_MANY);
    await hitRateLimit(ctx, "resume:all", 500, HOUR, TOO_MANY);

    await queueApplicantEmail(ctx, {
      kind: "ResumeLink",
      to: email,
      language: draft.language,
      link: resumeUrl(args.token),
    });
    if (!draft.answers.email) {
      await ctx.db.patch(draft._id, { answers: { ...draft.answers, email } });
    }
    return { ok: true };
  },
});

// ─── Documents ─────────────────────────────────────────────────────────────

function canUpload(draft: Doc<"applicationDrafts">): boolean {
  return draft.status === "draft" || !!draft.infoRequestedAt;
}

export const generateUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const draft = await requireDraft(ctx, args.token);
    if (!canUpload(draft)) throw userError("ALREADY_SUBMITTED", "This application was already sent.");
    await hitRateLimit(ctx, `upload:token:${draft._id}`, 20, HOUR, TOO_MANY);
    await hitRateLimit(ctx, "upload:all", 500, HOUR, TOO_MANY);
    return await ctx.storage.generateUploadUrl();
  },
});

export const attachDocument = mutation({
  args: { token: v.string(), storageId: v.string(), fileName: v.string(), documentType: v.string() },
  handler: async (ctx, args) => {
    if (args.storageId.length > 100 || args.fileName.length > 500 || args.documentType.length > 40) {
      throw userError("INVALID", "Something in the form doesn't look right.");
    }
    const draft = await requireDraft(ctx, args.token);
    if (!canUpload(draft)) throw userError("ALREADY_SUBMITTED", "This application was already sent.");
    await hitRateLimit(ctx, `attach:token:${draft._id}`, 20, HOUR, TOO_MANY);

    const existing = await ctx.db
      .query("applicationDocuments")
      .withIndex("by_draftId", (q) => q.eq("draftId", draft._id))
      .take(MAX_DOCUMENTS_PER_DRAFT + 1);
    const file = await checkUploadedFile(ctx, args.storageId);
    if (existing.length >= MAX_DOCUMENTS_PER_DRAFT) {
      await ctx.storage.delete(file.storageId);
      throw userError("TOO_MANY_FILES", "You can add up to 10 files.");
    }

    // After submission (staff asked for more), files go straight to the record.
    let applicationId: Id<"applications"> | undefined;
    if (draft.status === "submitted" && draft.applicationIds?.length) {
      const apps = (await Promise.all(draft.applicationIds.map((id) => ctx.db.get(id)))).filter(
        (a): a is Doc<"applications"> => a !== null
      );
      apps.sort((a, b) => (b.infoRequestedAt ?? 0) - (a.infoRequestedAt ?? 0));
      applicationId = apps[0]?._id;
    }

    const id = await ctx.db.insert("applicationDocuments", {
      storageId: file.storageId,
      draftId: draft._id,
      clientId: draft.status === "submitted" ? draft.clientId : undefined,
      applicationId,
      fileName: cleanFileName(args.fileName),
      contentType: file.contentType,
      size: file.size,
      documentType: cleanDocumentType(args.documentType),
      uploadedBy: "Applicant",
      verification: "pending",
      createdAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.documents.verify, { documentId: id, storageId: file.storageId });

    if (draft.status === "submitted" && applicationId) {
      await logAudit(ctx, { user: null, actorLabel: PUBLIC_ACTOR, action: "Create", entityType: "applicationDocuments", entityId: id, details: `Applicant added a document to application ${applicationId}` });
      const app = await ctx.db.get(applicationId);
      if (app?.assignedWorkerId) {
        await ctx.db.insert("notifications", {
          userId: app.assignedWorkerId,
          type: "StatusChange",
          title: "New document from applicant",
          message: `The applicant added a document to application ${app.referenceNumber ?? ""}.`.replace(" .", "."),
          link: `/applications/${app._id}`,
          isRead: false,
          relatedEntityId: app._id,
          createdAt: Date.now(),
        });
      }
    }
    return id;
  },
});

export const removeDocument = mutation({
  args: { token: v.string(), documentId: v.string() },
  handler: async (ctx, args) => {
    const draft = await requireDraft(ctx, args.token);
    if (draft.status !== "draft") throw userError("ALREADY_SUBMITTED", "Files can't be removed after you send the application.");
    if (args.documentId.length > 64) return;
    const id = ctx.db.normalizeId("applicationDocuments", args.documentId);
    if (!id) return;
    const doc = await ctx.db.get(id);
    if (!doc || doc.draftId !== draft._id || doc.clientId) return;
    await ctx.storage.delete(doc.storageId).catch(() => undefined);
    await ctx.db.delete(doc._id);
  },
});

// ─── Submit ────────────────────────────────────────────────────────────────

/** Fields that must be answered before sending, in form order. */
function missingFields(a: DraftAnswers, now: number): string[] {
  const missing: string[] = [];
  if (!a.firstName) missing.push("firstName");
  if (!a.lastName) missing.push("lastName");
  const dob = parseIsoDate(a.dateOfBirth);
  if (dob === null || dob > now || dob < now - 120 * 366 * DAY) missing.push("dateOfBirth");
  if (!a.phone && !a.email) missing.push("contact");
  if (a.phone && !isValidPhone(a.phone)) missing.push("phone");
  if (a.email && !isValidEmail(a.email)) missing.push("email");
  if (!isValidZip(a.zipCode)) missing.push("zipCode");
  if (!a.householdSize) missing.push("householdSize");
  if (a.hasDependents === undefined) missing.push("hasDependents");
  if (a.isVeteran === undefined) missing.push("isVeteran");
  if (a.hasDisability === undefined) missing.push("hasDisability");
  if (annualIncomeFrom(a) === null) missing.push("income");
  if (!a.housingStatus) missing.push("housingStatus");
  if (!a.urgency) missing.push("urgency");
  if (!(a.programIds ?? []).length) missing.push("programIds");
  return missing;
}

type Result = Doc<"applicationDrafts">["results"] extends (infer R)[] | undefined ? R : never;

export const submit = mutation({
  args: {
    token: v.string(),
    consentVersion: v.number(),
    consentAccepted: v.boolean(),
    website: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    if (args.website) return { ok: true };
    const draft = await requireDraft(ctx, args.token);
    if (draft.status !== "draft") return { ok: true };

    await hitRateLimit(ctx, `submit:token:${draft._id}`, 5, HOUR, TOO_MANY);
    await hitRateLimit(ctx, "submit:all", 300, HOUR, TOO_MANY);

    const now = Date.now();
    const a = cleanDraftAnswers(draft.answers);
    const missing = missingFields(a, now);
    if (missing.length) {
      throw new ConvexError({ code: "MISSING", message: "Please answer the questions marked as required.", fields: missing });
    }
    if (a.email) {
      await hitRateLimit(ctx, `submit:email:${await hashToken(a.email)}`, 5, DAY, TOO_MANY);
    }

    const consent = await getCurrentConsent(ctx);
    if (!args.consentAccepted) throw userError("CONSENT_REQUIRED", "Please read and accept the agreement.");
    if (args.consentVersion !== consent.version) {
      throw userError("CONSENT_CHANGED", "The agreement was updated. Please read it again.");
    }

    // Programs: only ones still open to the public.
    const programs: Doc<"programs">[] = [];
    for (const raw of a.programIds ?? []) {
      const id = ctx.db.normalizeId("programs", raw);
      const program = id ? await ctx.db.get(id) : null;
      if (program && isPublicProgram(program)) programs.push(program);
    }
    if (programs.length === 0) throw userError("NO_PROGRAMS", "Please choose at least one program.");

    const dateOfBirth = parseIsoDate(a.dateOfBirth)!;
    const householdSize = a.householdSize!;
    const annualIncome = annualIncomeFrom(a)!;
    const facts = factsFromAnswers(a);
    const wantsEmail = !!a.email && a.emailUpdates === true;

    const clientId = await ctx.db.insert("clients", {
      firstName: a.firstName!,
      lastName: a.lastName!,
      dateOfBirth,
      gender: (a.gender as Doc<"clients">["gender"] | undefined) ?? "PreferNotToSay",
      ethnicity: a.ethnicity,
      primaryLanguage: a.primaryLanguage ?? (draft.language === "es" ? "Spanish" : "English"),
      email: a.email,
      phone: a.phone ?? "",
      address: a.address,
      city: a.city,
      state: a.state,
      zipCode: a.zipCode,
      county: a.county,
      householdSize,
      incomeLevel: incomeLevelFor(annualIncome, householdSize),
      annualIncome,
      housingStatus: a.housingStatus as Doc<"clients">["housingStatus"],
      veteranStatus: a.isVeteran!,
      disabilityStatus: a.hasDisability!,
      hasDependents: a.hasDependents,
      preferredLanguage: draft.language,
      emailUpdates: wantsEmail,
      source: "PublicForm",
      createdAt: now,
      updatedAt: now,
    });
    await logAudit(ctx, { user: null, actorLabel: PUBLIC_ACTOR, action: "Create", entityType: "clients", entityId: clientId, details: "Created from the public application form" });

    const baseRef = generateReferenceNumber();
    const results: Result[] = [];
    const applicationIds: Id<"applications">[] = [];
    for (const [i, program] of programs.entries()) {
      const outcome = evaluateEligibility(rulesOf(program), facts, now);
      const referenceNumber = programs.length === 1 ? baseRef : `${baseRef}-${i + 1}`;
      const appId = await ctx.db.insert("applications", {
        clientId,
        programId: program._id,
        status: "Applied",
        submittedAt: now,
        referralSource: a.referralSource as Doc<"applications">["referralSource"],
        urgencyLevel: a.urgency as Doc<"applications">["urgencyLevel"],
        source: "PublicForm",
        referenceNumber,
        draftId: draft._id,
        applicantNeeds: a.needs,
        applicantStatement: a.statement,
        consentVersion: consent.version,
        consentAcceptedAt: now,
        consentLanguage: draft.language,
        eligibilityAtSubmit: outcome.status,
        lastApplicantEmailKind: wantsEmail ? "ApplicationReceived" : undefined,
        createdAt: now,
        updatedAt: now,
      });
      applicationIds.push(appId);
      results.push({
        programName: program.name,
        applied: true,
        status: outcome.status,
        reasonsEn: outcome.checks.map((c) => c.reason.en),
        reasonsEs: outcome.checks.map((c) => c.reason.es),
      });
      await logAudit(ctx, { user: null, actorLabel: PUBLIC_ACTOR, action: "Create", entityType: "applications", entityId: appId, details: `Online application ${referenceNumber} for ${program.name}` });
    }

    // Other open programs the applicant may qualify for, by their rules.
    const chosen = new Set(programs.map((p) => p._id));
    const others = [
      ...(await ctx.db.query("programs").withIndex("by_status", (q) => q.eq("status", "Active")).take(200)),
    ].filter((p) => isPublicProgram(p) && !chosen.has(p._id) && rulesOf(p) !== null);
    for (const program of others) {
      const outcome = evaluateEligibility(rulesOf(program), facts, now);
      if (outcome.status === "not_eligible" || outcome.checks.length === 0) continue;
      results.push({
        programName: program.name,
        applied: false,
        status: outcome.status,
        reasonsEn: outcome.checks.map((c) => c.reason.en),
        reasonsEs: outcome.checks.map((c) => c.reason.es),
      });
      if (results.filter((r) => !r.applied).length >= 6) break;
    }

    // Files added while filling in the form now belong to the record.
    const docs = await ctx.db
      .query("applicationDocuments")
      .withIndex("by_draftId", (q) => q.eq("draftId", draft._id))
      .take(MAX_DOCUMENTS_PER_DRAFT + 5);
    for (const doc of docs) {
      await ctx.db.patch(doc._id, { clientId, applicationId: applicationIds[0] });
    }

    // Tell staff, with no personal details in the notification.
    const recipients = new Set<Id<"users">>();
    for (const p of programs) recipients.add(p.managerId);
    const admins = await ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", "Admin")).take(50);
    for (const admin of admins) if (admin.isActive) recipients.add(admin._id);
    for (const userId of Array.from(recipients).slice(0, 60)) {
      const user = await ctx.db.get(userId);
      if (!user || !user.isActive) continue;
      const programName = programs.length === 1 ? programs[0].name : `${programs.length} programs`;
      await ctx.db.insert("notifications", {
        userId,
        type: "ApplicationReceived",
        title: "New online application",
        message: `Reference ${baseRef} applied for ${programName}.`,
        link: `/applications/${applicationIds[0]}`,
        isRead: false,
        relatedEntityId: applicationIds[0],
        createdAt: now,
      });
    }

    if (wantsEmail) {
      await queueApplicantEmail(ctx, {
        kind: "ApplicationReceived",
        to: a.email!,
        language: draft.language,
        referenceNumber: baseRef,
        applicationId: applicationIds[0],
        clientId,
      });
    }

    // The answers now live on the client record; the draft keeps only what the
    // confirmation screen needs, for 30 more days.
    await ctx.db.patch(draft._id, {
      status: "submitted",
      answers: {},
      step: LAST_STEP,
      referenceNumber: baseRef,
      clientId,
      applicationIds,
      results,
      submittedAt: now,
      updatedAt: now,
      expiresAt: now + DRAFT_LIFETIME_MS,
    });
    return { ok: true };
  },
});

// ─── Clean-up (daily cron) ─────────────────────────────────────────────────

export const purgeExpired = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ drafts: number; files: number; limits: number }> => {
    const now = Date.now();
    let files = 0;
    const expired = await ctx.db
      .query("applicationDrafts")
      .withIndex("by_expiresAt", (q) => q.lt("expiresAt", now))
      .take(100);
    for (const draft of expired) {
      const docs = await ctx.db
        .query("applicationDocuments")
        .withIndex("by_draftId", (q) => q.eq("draftId", draft._id))
        .take(50);
      for (const doc of docs) {
        if (doc.clientId) {
          await ctx.db.patch(doc._id, { draftId: undefined });
        } else {
          await ctx.storage.delete(doc.storageId).catch(() => undefined);
          await ctx.db.delete(doc._id);
          files++;
        }
      }
      await ctx.db.delete(draft._id);
    }

    // Uploads that were never attached (abandoned or rejected before attach).
    const recent = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", now - 3 * DAY).lt("_creationTime", now - DAY))
      .take(500);
    for (const file of recent) {
      const used = await ctx.db
        .query("applicationDocuments")
        .withIndex("by_storageId", (q) => q.eq("storageId", file._id))
        .first();
      if (!used) {
        await ctx.storage.delete(file._id).catch(() => undefined);
        files++;
      }
    }

    // Old rate-limit windows.
    let limits = 0;
    const oldLimits = await ctx.db
      .query("rateLimits")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", now - 2 * DAY))
      .take(500);
    for (const row of oldLimits) {
      if (row.windowStart < now - 2 * DAY) {
        await ctx.db.delete(row._id);
        limits++;
      }
    }

    if (expired.length === 100) {
      await ctx.scheduler.runAfter(1000, internal.publicIntake.purgeExpired, {});
    }
    return { drafts: expired.length, files, limits };
  },
});
