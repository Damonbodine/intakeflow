// Staff side of program eligibility rules: edit them on the program page, and
// see each rule's result on the application and client pages.

import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { Doc } from "./_generated/dataModel";
import { getStaffUser, requireRole } from "./authHelpers";
import { evaluateEligibility, FPL_NOTE, normalizeCounty, normalizeZip } from "./lib/eligibility";
import { factsFromClient, isPublicProgram, rulesOf } from "./lib/facts";
import { FPL_TABLE, incomeLimitFor } from "./lib/fpl";
import { HOUSING_STATUSES } from "./lib/intakeAnswers";
import { logAudit, userError } from "./lib/intake";

function check(program: Doc<"programs">, client: Doc<"clients">, now: number) {
  const outcome = evaluateEligibility(rulesOf(program), factsFromClient(client), now);
  return {
    programId: program._id,
    programName: program.name,
    status: outcome.status,
    summary: outcome.summary.en,
    checks: outcome.checks.map((c) => ({ rule: c.rule, result: c.result, label: c.label.en, reason: c.reason.en })),
  };
}

/** Staff only: each rule's result for this application's client and program. */
export const forApplication = query({
  args: { applicationId: v.id("applications") },
  handler: async (ctx, args) => {
    if (!(await getStaffUser(ctx))) return null;
    const app = await ctx.db.get(args.applicationId);
    if (!app) return null;
    const [client, program] = await Promise.all([ctx.db.get(app.clientId), ctx.db.get(app.programId)]);
    if (!client || !program) return null;
    return {
      ...check(program, client, Date.now()),
      atSubmit: app.eligibilityAtSubmit ?? null,
      hasRules: rulesOf(program) !== null,
      note: FPL_NOTE.en,
    };
  },
});

/** Staff only: results for every program the client applied to, plus other open programs with rules. */
export const forClient = query({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    if (!(await getStaffUser(ctx))) return null;
    const client = await ctx.db.get(args.clientId);
    if (!client) return null;
    const now = Date.now();
    const apps = await ctx.db
      .query("applications")
      .withIndex("by_clientId", (q) => q.eq("clientId", args.clientId))
      .take(50);
    const appliedIds = new Set(apps.map((a) => a.programId));
    const applied = [];
    for (const app of apps) {
      const program = await ctx.db.get(app.programId);
      if (program) applied.push({ applicationId: app._id, applicationStatus: app.status, ...check(program, client, now) });
    }
    const active = await ctx.db.query("programs").withIndex("by_status", (q) => q.eq("status", "Active")).take(200);
    const suggestions = active
      .filter((p) => !appliedIds.has(p._id) && isPublicProgram(p) && rulesOf(p) !== null)
      .map((p) => check(p, client, now))
      .filter((r) => r.status !== "not_eligible" && r.checks.length > 0)
      .slice(0, 8);
    return { applied, suggestions, incomeKnown: typeof client.annualIncome === "number", note: FPL_NOTE.en };
  },
});

/** Staff only: a program's rules and the dollar limits they mean, for the editor. */
export const getRules = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, args) => {
    if (!(await getStaffUser(ctx))) return null;
    const program = await ctx.db.get(args.programId);
    if (!program) return null;
    const rules = rulesOf(program);
    const editor = program.eligibilityRules?.updatedBy ? await ctx.db.get(program.eligibilityRules.updatedBy) : null;
    return {
      rules,
      updatedAt: program.eligibilityRules?.updatedAt ?? null,
      updatedByName: editor?.name ?? null,
      acceptsPublicApplications: isPublicProgram(program),
      publicSwitch: program.acceptsPublicApplications !== false,
      status: program.status,
      fplYear: FPL_TABLE.year,
      note: FPL_NOTE.en,
      incomeLimits:
        typeof rules?.incomeLimitPercentFpl === "number"
          ? [1, 2, 3, 4, 5, 6, 7, 8].map((size) => ({ size, limit: incomeLimitFor(size, rules.incomeLimitPercentFpl!) }))
          : [],
    };
  },
});

const rulesArg = v.object({
  incomeLimitPercentFpl: v.optional(v.number()),
  minAge: v.optional(v.number()),
  maxAge: v.optional(v.number()),
  zipCodes: v.optional(v.array(v.string())),
  counties: v.optional(v.array(v.string())),
  requireDependents: v.optional(v.boolean()),
  requireVeteran: v.optional(v.boolean()),
  requireDisability: v.optional(v.boolean()),
  housingStatuses: v.optional(v.array(v.string())),
});

const isWholeIn = (n: number | undefined, min: number, max: number) =>
  n === undefined || (Number.isInteger(n) && n >= min && n <= max);

/** Admins and program managers: replace a program's rules. Empty fields mean "no rule". */
export const updateRules = mutation({
  args: { programId: v.id("programs"), rules: rulesArg },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["Admin", "ProgramManager"]);
    const program = await ctx.db.get(args.programId);
    if (!program) throw userError("NOT_FOUND", "Program not found");
    const r = args.rules;

    if (!isWholeIn(r.incomeLimitPercentFpl, 1, 1000)) throw userError("INVALID", "Income limit must be a whole percent from 1 to 1000.");
    if (!isWholeIn(r.minAge, 0, 120) || !isWholeIn(r.maxAge, 0, 120)) throw userError("INVALID", "Ages must be whole numbers from 0 to 120.");
    if (r.minAge !== undefined && r.maxAge !== undefined && r.minAge > r.maxAge) throw userError("INVALID", "Minimum age is higher than maximum age.");
    if ((r.zipCodes?.length ?? 0) > 300) throw userError("INVALID", "At most 300 ZIP codes.");
    if ((r.counties?.length ?? 0) > 60) throw userError("INVALID", "At most 60 counties.");

    const zipCodes: string[] = [];
    for (const raw of r.zipCodes ?? []) {
      const zip = normalizeZip(raw.slice(0, 20));
      if (!zip) throw userError("INVALID", `"${raw.slice(0, 20)}" is not a 5-digit ZIP code.`);
      if (!zipCodes.includes(zip)) zipCodes.push(zip);
    }
    const counties: string[] = [];
    for (const raw of r.counties ?? []) {
      const name = raw.trim().replace(/\s+/g, " ").slice(0, 60);
      if (!name || !normalizeCounty(name)) continue;
      if (!counties.some((c) => normalizeCounty(c) === normalizeCounty(name))) counties.push(name);
    }
    const housingStatuses = (r.housingStatuses ?? []).filter((s) => (HOUSING_STATUSES as readonly string[]).includes(s));

    const next = {
      incomeLimitPercentFpl: r.incomeLimitPercentFpl,
      minAge: r.minAge,
      maxAge: r.maxAge,
      zipCodes: zipCodes.length ? zipCodes : undefined,
      counties: counties.length ? counties : undefined,
      requireDependents: r.requireDependents || undefined,
      requireVeteran: r.requireVeteran || undefined,
      requireDisability: r.requireDisability || undefined,
      housingStatuses: housingStatuses.length ? Array.from(new Set(housingStatuses)) : undefined,
      updatedAt: Date.now(),
      updatedBy: user._id,
    };
    await ctx.db.patch(program._id, { eligibilityRules: next, updatedAt: Date.now() });
    await logAudit(ctx, {
      user,
      action: "Update",
      entityType: "programs",
      entityId: program._id,
      details: "Updated eligibility rules",
      previousValue: program.eligibilityRules ? JSON.stringify(rulesOf(program)).slice(0, 2000) : undefined,
    });
  },
});

/** Admins and program managers: show or hide a program on the public form. */
export const setPublicApplications = mutation({
  args: { programId: v.id("programs"), accepts: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["Admin", "ProgramManager"]);
    const program = await ctx.db.get(args.programId);
    if (!program) throw userError("NOT_FOUND", "Program not found");
    await ctx.db.patch(program._id, { acceptsPublicApplications: args.accepts, updatedAt: Date.now() });
    await logAudit(ctx, {
      user,
      action: "Update",
      entityType: "programs",
      entityId: program._id,
      details: args.accepts ? "Opened to online applications" : "Closed to online applications",
    });
  },
});
