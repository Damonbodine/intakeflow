import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getActiveUser, getStaffUser } from "./authHelpers";

// Everyone only reads and clears their own notifications.

export const listByUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const me = await getActiveUser(ctx);
    if (!me || me._id !== args.userId) return [];

    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_userId", (q) => q.eq("userId", args.userId))
      .collect();

    // Sort by createdAt descending (newest first)
    notifications.sort((a, b) => b.createdAt - a.createdAt);
    return notifications;
  },
});

export const getUnreadCount = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return 0;
    const me = await getActiveUser(ctx);
    if (!me || me._id !== args.userId) return 0;

    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_userId_isRead", (q) => q.eq("userId", args.userId).eq("isRead", false))
      .collect();

    return unread.length;
  },
});

export const markAsRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const me = await getActiveUser(ctx);
    const notification = await ctx.db.get(args.id);
    if (!me || !notification || notification.userId !== me._id) throw new Error("Notification not found");

    await ctx.db.patch(args.id, { isRead: true });
  },
});

export const markAllAsRead = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const me = await getActiveUser(ctx);
    if (!me || me._id !== args.userId) throw new Error("Not authenticated");

    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_userId_isRead", (q) => q.eq("userId", args.userId).eq("isRead", false))
      .collect();

    await Promise.all(
      unread.map((n) => ctx.db.patch(n._id, { isRead: true }))
    );
  },
});

export const create = mutation({
  args: {
    userId: v.id("users"),
    title: v.string(),
    message: v.string(),
    type: v.optional(v.string()),
    linkUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    // Only staff send notifications.
    if (!(await getStaffUser(ctx))) throw new Error("Not authenticated");

    const id = await ctx.db.insert("notifications", {
      userId: args.userId,
      type: (args.type as any) ?? "SystemAlert",
      title: args.title,
      message: args.message,
      link: args.linkUrl,
      isRead: false,
      createdAt: Date.now(),
    });

    return id;
  },
});