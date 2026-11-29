import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getActiveUser, getStaffUser } from "./authHelpers";

const roleValidator = v.union(
  v.literal("Admin"),
  v.literal("ProgramManager"),
  v.literal("IntakeWorker"),
  v.literal("ClientUser")
);

// The signed-in person's own record, active or not, so the app can show a
// "Waiting for access" screen. Returns null before their first sign-in sync.
export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();
    return user;
  },
});

export const getById = query({
  args: { id: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const me = await getActiveUser(ctx);
    if (!me) return null;
    if (me._id !== args.id && !(await getStaffUser(ctx))) return null;
    return await ctx.db.get(args.id);
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    if (!(await getStaffUser(ctx))) return [];
    return await ctx.db.query("users").collect();
  },
});

// Creates or refreshes the signed-in user's own record from the verified Clerk
// identity. The browser can't choose the clerkId, email or role. New accounts
// are Client Users and inactive until an Admin activates them.
export const upsertCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();

    const email = (identity.email ?? "").toLowerCase();
    const name =
      identity.name ||
      [identity.givenName, identity.familyName].filter(Boolean).join(" ") ||
      email ||
      "User";
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: email || existing.email,
        name: name || existing.name,
        ...(identity.pictureUrl !== undefined ? { avatarUrl: identity.pictureUrl } : {}),
        lastLoginAt: now,
        updatedAt: now,
      });
      return existing._id;
    }

    const id = await ctx.db.insert("users", {
      clerkId: identity.subject,
      email,
      name,
      role: "ClientUser",
      isActive: false,
      avatarUrl: identity.pictureUrl,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert("auditLogs", {
      userId: id,
      action: "Create",
      entityType: "users",
      entityId: id,
      details: "User account created",
      createdAt: now,
    });

    return id;
  },
});

// Profile edits: anyone can edit their own name and phone. Only an Admin can
// edit someone else, change a role or activation, or link a Client User to a
// client record. An Admin can't remove their own admin access.
export const update = mutation({
  args: {
    id: v.id("users"),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
    role: v.optional(roleValidator),
    isActive: v.optional(v.boolean()),
    clientId: v.optional(v.union(v.id("clients"), v.null())),
    phone: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const me = await getActiveUser(ctx);
    if (!me) throw new Error("Not authenticated");

    const isAdmin = me.role === "Admin";
    const isSelf = me._id === args.id;
    if (!isAdmin && !isSelf) throw new Error("Your role does not have permission for this action");
    const adminOnly = args.role !== undefined || args.isActive !== undefined || args.clientId !== undefined;
    if (adminOnly && !isAdmin) throw new Error("Your role does not have permission for this action");
    if (isSelf && (args.isActive === false || (args.role !== undefined && args.role !== "Admin"))) {
      throw new Error("You can't remove your own admin access");
    }

    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("User not found");

    const updates: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.firstName !== undefined || args.lastName !== undefined) {
      const fName = args.firstName ?? existing.name.split(" ")[0] ?? "";
      const lName = args.lastName ?? existing.name.split(" ").slice(1).join(" ") ?? "";
      updates.name = [fName, lName].filter(Boolean).join(" ");
    }
    if (args.phone !== undefined) updates.phone = args.phone;
    if (args.imageUrl !== undefined) updates.avatarUrl = args.imageUrl;
    if (args.role !== undefined) updates.role = args.role;
    if (args.isActive !== undefined) updates.isActive = args.isActive;
    if (args.clientId !== undefined) {
      if (args.clientId !== null && !(await ctx.db.get(args.clientId))) {
        throw new Error("Client not found");
      }
      updates.clientId = args.clientId ?? undefined;
    }

    await ctx.db.patch(args.id, updates);

    await ctx.db.insert("auditLogs", {
      userId: me._id,
      action: "Update",
      entityType: "users",
      entityId: args.id,
      details: adminOnly ? "Updated user access" : "Updated user profile",
      createdAt: Date.now(),
    });
  },
});

// Admin only: list users for the access screen.
export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const me = await getActiveUser(ctx);
    if (!me || me.role !== "Admin") return [];
    return await ctx.db.query("users").collect();
  },
});

// Bootstrap the first Admin in a fresh deployment. Not callable from the
// browser; run it from the Convex CLI after that person has signed in once:
//   npx convex run users:activateAdmin '{"email":"admin@example.org"}' --prod
export const activateAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const matches = (await ctx.db.query("users").collect()).filter(
      (u) => u.email.toLowerCase() === email
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}`);
    }
    await ctx.db.patch(matches[0]._id, { role: "Admin", isActive: true, updatedAt: Date.now() });
    return matches[0]._id;
  },
});

