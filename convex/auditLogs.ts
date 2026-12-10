import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getActiveUser, getStaffUser } from "./authHelpers";

async function isAdmin(ctx: Parameters<typeof getActiveUser>[0]) {
  const user = await getActiveUser(ctx);
  return user?.role === "Admin";
}

export const list = query({
  args: {
    action: v.optional(v.string()),
    entityType: v.optional(v.string()),
    userId: v.optional(v.id("users")),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    if (!(await isAdmin(ctx))) return [];

    let logs;
    if (args.action) {
      logs = await ctx.db
        .query("auditLogs")
        .withIndex("by_action", (q) => q.eq("action", args.action as any))
        .collect();
    } else if (args.entityType) {
      logs = await ctx.db
        .query("auditLogs")
        .withIndex("by_entityType", (q) => q.eq("entityType", args.entityType!))
        .collect();
    } else if (args.userId) {
      logs = await ctx.db
        .query("auditLogs")
        .withIndex("by_userId", (q) => q.eq("userId", args.userId!))
        .collect();
    } else {
      logs = await ctx.db.query("auditLogs").collect();
    }

    // Apply date filters
    if (args.startDate) {
      const startTs = new Date(args.startDate).getTime();
      logs = logs.filter((l) => l.createdAt >= startTs);
    }
    if (args.endDate) {
      const endTs = new Date(args.endDate).getTime();
      logs = logs.filter((l) => l.createdAt <= endTs);
    }

    // Sort by createdAt descending
    logs.sort((a, b) => b.createdAt - a.createdAt);

    // Resolve user names
    return await Promise.all(
      logs.map(async (log) => {
        const user = log.userId ? await ctx.db.get(log.userId) : null;
        return {
          ...log,
          userName: user?.name ?? log.actorLabel ?? "Unknown",
        };
      })
    );
  },
});

export const getById = query({
  args: { id: v.id("auditLogs") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    if (!(await isAdmin(ctx))) return null;

    const log = await ctx.db.get(args.id);
    if (!log) return null;

    const user = log.userId ? await ctx.db.get(log.userId) : null;
    return { ...log, userName: user?.name ?? log.actorLabel ?? "Unknown" };
  },
});

export const create = mutation({
  args: {
    userId: v.optional(v.id("users")),
    action: v.string(),
    entityType: v.string(),
    entityId: v.string(),
    details: v.optional(v.string()),
    ipAddress: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    // Entries are always recorded as the signed-in staff member.
    const me = await getStaffUser(ctx);
    if (!me) throw new Error("Not authenticated");
    if (args.userId !== undefined && args.userId !== me._id) {
      throw new Error("Audit entries are always recorded as yourself");
    }

    const id = await ctx.db.insert("auditLogs", {
      userId: me._id,
      action: args.action as any,
      entityType: args.entityType,
      entityId: args.entityId,
      details: args.details,
      createdAt: Date.now(),
    });

    return id;
  },
});