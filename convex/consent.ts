import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getStaffUser, requireRole } from "./authHelpers";
import { DEFAULT_CONSENT, getCurrentConsent } from "./lib/consent";
import { cleanText, logAudit, userError } from "./lib/intake";

const MAX_CONSENT_LENGTH = 8000;

/** Staff only: the current text and every earlier version. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    if (!(await getStaffUser(ctx))) return null;
    const current = await getCurrentConsent(ctx);
    const rows = await ctx.db.query("consentVersions").withIndex("by_version").order("desc").take(100);
    const versions = await Promise.all(
      rows.map(async (row) => {
        const author = await ctx.db.get(row.createdBy);
        return { version: row.version, textEn: row.textEn, textEs: row.textEs, createdAt: row.createdAt, createdByName: author?.name ?? "Unknown" };
      })
    );
    const hasDefault = !rows.some((r) => r.version === DEFAULT_CONSENT.version);
    if (hasDefault) {
      versions.push({ ...DEFAULT_CONSENT, createdByName: "Built-in default" });
    }
    return { current, versions };
  },
});

/** Admins only: publish a new version. Older agreements keep their version. */
export const publish = mutation({
  args: { textEn: v.string(), textEs: v.string() },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["Admin"]);
    if (args.textEn.length > MAX_CONSENT_LENGTH || args.textEs.length > MAX_CONSENT_LENGTH) {
      throw userError("TOO_LONG", "The agreement is too long (8,000 characters at most).");
    }
    const textEn = cleanText(args.textEn, MAX_CONSENT_LENGTH, true);
    const textEs = cleanText(args.textEs, MAX_CONSENT_LENGTH, true);
    if (textEn.length < 20 || textEs.length < 20) throw userError("INVALID", "Please fill in both the English and Spanish text.");
    const current = await getCurrentConsent(ctx);
    const version = current.version + 1;
    await ctx.db.insert("consentVersions", { version, textEn, textEs, createdBy: user._id, createdAt: Date.now() });
    await logAudit(ctx, { user, action: "Create", entityType: "consentVersions", entityId: String(version), details: `Published consent version ${version}` });
    return version;
  },
});
