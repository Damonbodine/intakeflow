// Unduplicated client counts for funders. Counts only: no names or contact
// details ever leave this module, and counts from 1 to 4 can be hidden so a
// small group can't be picked out.

import { mutation, query, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { getStaffUser, requireRole, STAFF_ROLES } from "./authHelpers";
import { ageOn } from "./lib/eligibility";
import { toCsv } from "./lib/csv";
import { DAY, logAudit, userError } from "./lib/intake";

const SMALL_CELL = 5;
const MAX_RANGE_MS = 5 * 366 * DAY;

type Args = { start: number; end: number; programId?: Id<"programs">; suppressSmallCells: boolean };
type Cell = { label: string; count: number | null };
type Breakdown = { key: string; title: string; rows: Cell[] };

const AGE_GROUPS: [string, number, number][] = [
  ["0 to 17", 0, 17],
  ["18 to 24", 18, 24],
  ["25 to 44", 25, 44],
  ["45 to 64", 45, 64],
  ["65 and older", 65, 200],
];

const LABELS: Record<string, Record<string, string>> = {
  gender: { Male: "Male", Female: "Female", NonBinary: "Non-binary", Other: "Other", PreferNotToSay: "Prefer not to say" },
  incomeLevel: {
    NoIncome: "No income",
    BelowPoverty: "Below poverty level",
    LowIncome: "Low income",
    ModerateIncome: "Moderate income",
    AboveModerate: "Above moderate",
  },
  housingStatus: { Housed: "Housed", AtRisk: "At risk", Homeless: "Homeless", Transitional: "Transitional", Shelter: "Shelter" },
};

function validate(args: Args) {
  if (!Number.isFinite(args.start) || !Number.isFinite(args.end) || args.end < args.start) {
    throw userError("INVALID", "Please choose a start date before the end date.");
  }
  if (args.end - args.start > MAX_RANGE_MS) throw userError("INVALID", "Please choose a range of 5 years or less.");
}

async function computeReport(ctx: QueryCtx, args: Args) {
  validate(args);
  const { start, end } = args;

  const enrollments = args.programId
    ? await ctx.db.query("enrollments").withIndex("by_programId", (q) => q.eq("programId", args.programId!)).collect()
    : await ctx.db.query("enrollments").collect();
  const served = enrollments.filter((e) => e.startDate <= end && (e.actualEndDate ?? Number.POSITIVE_INFINITY) >= start);

  const applications = args.programId
    ? await ctx.db.query("applications").withIndex("by_programId", (q) => q.eq("programId", args.programId!)).collect()
    : await ctx.db.query("applications").collect();
  const applied = applications.filter((a) => a.submittedAt >= start && a.submittedAt <= end);

  const servedClientIds = Array.from(new Set(served.map((e) => e.clientId)));
  const clients = (await Promise.all(servedClientIds.map((id) => ctx.db.get(id)))).filter(
    (c): c is Doc<"clients"> => c !== null
  );

  const hide = (n: number) => (args.suppressSmallCells && n > 0 && n < SMALL_CELL ? null : n);

  // Per program: unique clients in each (one client can count in several).
  const byProgramMap = new Map<Id<"programs">, Set<Id<"clients">>>();
  for (const e of served) {
    if (!byProgramMap.has(e.programId)) byProgramMap.set(e.programId, new Set());
    byProgramMap.get(e.programId)!.add(e.clientId);
  }
  const byProgram: Cell[] = [];
  for (const [programId, set] of byProgramMap) {
    const program = await ctx.db.get(programId);
    byProgram.push({ label: program?.name ?? "Deleted program", count: hide(set.size) });
  }
  byProgram.sort((a, b) => a.label.localeCompare(b.label));

  const tally = (key: string, title: string, valueOf: (c: Doc<"clients">) => string, order?: string[]): Breakdown => {
    const counts = new Map<string, number>();
    for (const c of clients) counts.set(valueOf(c), (counts.get(valueOf(c)) ?? 0) + 1);
    const keys = order ? order.filter((k) => counts.has(k)) : Array.from(counts.keys()).sort();
    return { key, title, rows: keys.map((k) => ({ label: LABELS[key]?.[k] ?? k, count: hide(counts.get(k)!) })) };
  };

  const ageGroup = (c: Doc<"clients">) => {
    const age = ageOn(c.dateOfBirth, end);
    return AGE_GROUPS.find(([, lo, hi]) => age >= lo && age <= hi)?.[0] ?? "Unknown";
  };
  const household = (c: Doc<"clients">) =>
    c.householdSize <= 1 ? "1 person" : c.householdSize === 2 ? "2 people" : c.householdSize <= 4 ? "3 to 4 people" : "5 or more people";

  const breakdowns: Breakdown[] = [
    tally("ageGroup", "Age at end of period", ageGroup, [...AGE_GROUPS.map((g) => g[0]), "Unknown"]),
    tally("gender", "Gender", (c) => c.gender, Object.keys(LABELS.gender)),
    tally("ethnicity", "Race or ethnicity", (c) => (c.ethnicity?.trim() ? c.ethnicity.trim() : "Not recorded")),
    tally("primaryLanguage", "Primary language", (c) => c.primaryLanguage || "Not recorded"),
    tally("householdSize", "Household size", household, ["1 person", "2 people", "3 to 4 people", "5 or more people"]),
    tally("incomeLevel", "Income level", (c) => c.incomeLevel, Object.keys(LABELS.incomeLevel)),
    tally("housingStatus", "Housing", (c) => c.housingStatus, Object.keys(LABELS.housingStatus)),
    tally("veteran", "Veteran", (c) => (c.veteranStatus ? "Yes" : "No"), ["Yes", "No"]),
    tally("disability", "Disability", (c) => (c.disabilityStatus ? "Yes" : "No"), ["Yes", "No"]),
  ];

  const programName = args.programId ? (await ctx.db.get(args.programId))?.name ?? "Unknown program" : null;
  return {
    start,
    end,
    programName,
    suppressSmallCells: args.suppressSmallCells,
    uniqueClientsServed: clients.length,
    enrollmentsInPeriod: served.length,
    uniqueApplicants: new Set(applied.map((a) => a.clientId)).size,
    applicationsInPeriod: applied.length,
    onlineApplications: applied.filter((a) => a.source === "PublicForm").length,
    byProgram,
    breakdowns,
  };
}

const reportArgs = {
  start: v.number(),
  end: v.number(),
  programId: v.optional(v.id("programs")),
  suppressSmallCells: v.boolean(),
};

/** Staff only. */
export const unduplicated = query({
  args: reportArgs,
  handler: async (ctx, args) => {
    if (!(await getStaffUser(ctx))) return null;
    return await computeReport(ctx, args);
  },
});

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Staff only: the same report as CSV. Each export is recorded in the audit log. */
export const exportCsv = mutation({
  args: reportArgs,
  handler: async (ctx, args): Promise<{ filename: string; csv: string }> => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const r = await computeReport(ctx, args);
    const show = (n: number | null) => (n === null ? `fewer than ${SMALL_CELL}` : n);

    const rows: (string | number | null)[][] = [
      ["Unduplicated clients report"],
      ["Period", `${isoDate(r.start)} to ${isoDate(r.end)}`],
      ["Program", r.programName ?? "All programs"],
      ["Small counts hidden", r.suppressSmallCells ? `Yes (1 to ${SMALL_CELL - 1})` : "No"],
      [],
      ["Measure", "Count"],
      ["Unique clients served", r.uniqueClientsServed],
      ["Enrollments active in period", r.enrollmentsInPeriod],
      ["Unique applicants", r.uniqueApplicants],
      ["Applications received", r.applicationsInPeriod],
      ["Applications from the online form", r.onlineApplications],
      [],
      ["Unique clients served by program", "Count"],
      ...r.byProgram.map((c) => [c.label, show(c.count)]),
    ];
    for (const b of r.breakdowns) {
      rows.push([], [b.title, "Count"], ...b.rows.map((c) => [c.label, show(c.count)]));
    }

    await logAudit(ctx, {
      user,
      action: "Export",
      entityType: "reports",
      entityId: "unduplicated-clients",
      details: `Exported unduplicated clients report, ${isoDate(r.start)} to ${isoDate(r.end)}${r.programName ? `, ${r.programName}` : ""}`,
    });
    return { filename: `unduplicated-clients-${isoDate(r.start)}-to-${isoDate(r.end)}.csv`, csv: toCsv(rows) };
  },
});
