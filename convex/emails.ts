import { internalAction, internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { getStaffUser, requireRole } from "./authHelpers";
import { redactResumeLinks } from "./lib/email";

const RESEND_URL = "https://api.resend.com/emails";
const MAX_ATTEMPTS = 4;

type Claimed = { to: string; subject: string; html: string; text: string; attempts: number };

// Takes a queued message for sending, so two runs never send it twice.
export const claim = internalMutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<Claimed | null> => {
    const msg = await ctx.db.get(args.id);
    if (!msg || msg.status !== "queued") return null;
    const attempts = msg.attempts + 1;
    await ctx.db.patch(args.id, { status: "sending", attempts });
    return { to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, attempts };
  },
});

export const finish = internalMutation({
  args: {
    id: v.id("outbox"),
    status: v.union(v.literal("sent"), v.literal("logged"), v.literal("failed")),
    providerId: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<void> => {
    const msg = await ctx.db.get(args.id);
    if (!msg) return;
    const patch: Partial<Doc<"outbox">> = {
      status: args.status,
      providerId: args.providerId,
      error: args.error,
      sentAt: args.status === "sent" || args.status === "logged" ? Date.now() : undefined,
    };
    // Once delivered, keep only a copy without the private resume link.
    if (args.status === "sent") {
      patch.html = redactResumeLinks(msg.html);
      patch.text = redactResumeLinks(msg.text);
    }
    await ctx.db.patch(args.id, patch);
  },
});

export const requeue = internalMutation({
  args: { id: v.id("outbox"), error: v.string(), delayMs: v.number() },
  handler: async (ctx, args): Promise<void> => {
    await ctx.db.patch(args.id, { status: "queued", error: args.error });
    await ctx.scheduler.runAfter(args.delayMs, internal.emails.send, { id: args.id });
  },
});

export const send = internalAction({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<void> => {
    const msg: Claimed | null = await ctx.runMutation(internal.emails.claim, { id: args.id });
    if (!msg) return;

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) {
      await ctx.runMutation(internal.emails.finish, { id: args.id, status: "logged" });
      return;
    }

    let error = "Unknown error";
    let retryable = true;
    try {
      const res = await fetch(RESEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          // Resend drops a repeat of the same key, so a retry never double-sends.
          "Idempotency-Key": `outbox-${args.id}`,
        },
        body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text }),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        await ctx.runMutation(internal.emails.finish, {
          id: args.id,
          status: "sent",
          providerId: typeof data.id === "string" ? data.id : undefined,
        });
        return;
      }
      const body = (await res.text().catch(() => "")).slice(0, 300);
      error = `Resend ${res.status}: ${body}`;
      retryable = res.status === 429 || res.status >= 500;
    } catch (e) {
      error = `Network error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
    }

    if (retryable && msg.attempts < MAX_ATTEMPTS) {
      // 1 min, 5 min, 25 min
      const delayMs = 60_000 * Math.pow(5, msg.attempts - 1);
      await ctx.runMutation(internal.emails.requeue, { id: args.id, error, delayMs });
    } else {
      await ctx.runMutation(internal.emails.finish, { id: args.id, status: "failed", error });
    }
  },
});

// ─── Staff Outbox ──────────────────────────────────────────────────────────

type OutboxRow = Omit<Doc<"outbox">, "html" | "text">;

function summarize(msg: Doc<"outbox">): OutboxRow {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { html, text, ...rest } = msg;
  return rest;
}

export const list = query({
  args: {},
  handler: async (ctx): Promise<{ rows: OutboxRow[]; providerConfigured: boolean; canRetry: boolean }> => {
    const caller = await getStaffUser(ctx);
    if (!caller) return { rows: [], providerConfigured: false, canRetry: false };
    const providerConfigured = !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
    const rows = await ctx.db.query("outbox").order("desc").take(200);
    return {
      rows: rows.map(summarize),
      providerConfigured,
      canRetry: caller.role === "Admin" || caller.role === "ProgramManager",
    };
  },
});

export const get = query({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<Doc<"outbox"> | null> => {
    if (!(await getStaffUser(ctx))) return null;
    const msg = await ctx.db.get(args.id);
    if (!msg) return null;
    // Staff never see an applicant's private resume link.
    return { ...msg, html: redactResumeLinks(msg.html), text: redactResumeLinks(msg.text) };
  },
});

export const retry = mutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<void> => {
    await requireRole(ctx, ["Admin", "ProgramManager"]);
    const msg = await ctx.db.get(args.id);
    if (!msg) throw new Error("Message not found");
    if (msg.status !== "failed" && msg.status !== "logged") {
      throw new Error("Only failed or logged messages can be sent again");
    }
    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
      throw new Error("Email isn't connected yet. Set RESEND_API_KEY and EMAIL_FROM first.");
    }
    const id: Id<"outbox"> = msg._id;
    await ctx.db.patch(id, { status: "queued", error: undefined, attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.emails.send, { id });
  },
});
