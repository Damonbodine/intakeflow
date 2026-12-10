import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getStaffUser, canSeeClient, requireRole, STAFF_ROLES } from "./authHelpers";
import { queueApplicantEmail, queueStatusEmail, resumeUrl } from "./lib/applicantEmails";
import { getConsentVersion } from "./lib/consent";
import { DRAFT_LIFETIME_MS, generateToken, hashToken, logAudit, userError } from "./lib/intake";

export const list = query({
  args: {
    status: v.optional(v.string()),
    programId: v.optional(v.id("programs")),
    assignedWorkerId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    if (!(await getStaffUser(ctx))) return [];

    let applications;
    if (args.programId && args.status) {
      applications = await ctx.db
        .query("applications")
        .withIndex("by_programId_status", (q) =>
          q.eq("programId", args.programId!).eq("status", args.status as any)
        )
        .collect();
    } else if (args.programId) {
      applications = await ctx.db
        .query("applications")
        .withIndex("by_programId", (q) => q.eq("programId", args.programId!))
        .collect();
    } else if (args.status) {
      applications = await ctx.db
        .query("applications")
        .withIndex("by_status", (q) => q.eq("status", args.status as any))
        .collect();
    } else if (args.assignedWorkerId) {
      applications = await ctx.db
        .query("applications")
        .withIndex("by_assignedWorkerId", (q) => q.eq("assignedWorkerId", args.assignedWorkerId!))
        .collect();
    } else {
      applications = await ctx.db.query("applications").collect();
    }

    return await Promise.all(
      applications.map(async (app) => {
        const client = await ctx.db.get(app.clientId);
        const program = await ctx.db.get(app.programId);
        const worker = app.assignedWorkerId ? await ctx.db.get(app.assignedWorkerId) : null;
        return {
          ...app,
          clientName: client ? `${client.firstName} ${client.lastName}` : "Unknown",
          programName: program?.name ?? "Unknown",
          assignedWorkerName: worker?.name ?? undefined,
        };
      })
    );
  },
});

export const getById = query({
  args: { id: v.id("applications") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    if (!(await getStaffUser(ctx))) return null;

    const app = await ctx.db.get(args.id);
    if (!app) return null;

    const client = await ctx.db.get(app.clientId);
    const program = await ctx.db.get(app.programId);
    const worker = app.assignedWorkerId ? await ctx.db.get(app.assignedWorkerId) : null;

    return {
      ...app,
      clientName: client ? `${client.firstName} ${client.lastName}` : "Unknown",
      programName: program?.name ?? "Unknown",
      assignedWorkerName: worker?.name ?? undefined,
    };
  },
});

export const listByClient = query({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    if (!(await canSeeClient(ctx, args.clientId))) return [];
    // Client Users see their own records, without staff-only notes and scores.
    const isStaff = (await getStaffUser(ctx)) !== null;

    const applications = await ctx.db
      .query("applications")
      .withIndex("by_clientId", (q) => q.eq("clientId", args.clientId))
      .collect();

    return await Promise.all(
      applications.map(async (app) => {
        const program = await ctx.db.get(app.programId);
        return {
          ...app,
          notes: isStaff ? app.notes : undefined,
          priorityScore: isStaff ? app.priorityScore : undefined,
          assignedWorkerId: isStaff ? app.assignedWorkerId : undefined,
          programName: program?.name ?? "Unknown",
        };
      })
    );
  },
});

export const listByProgram = query({
  args: { programId: v.id("programs") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    if (!(await getStaffUser(ctx))) return [];

    const applications = await ctx.db
      .query("applications")
      .withIndex("by_programId", (q) => q.eq("programId", args.programId))
      .collect();

    return await Promise.all(
      applications.map(async (app) => {
        const client = await ctx.db.get(app.clientId);
        return {
          ...app,
          clientName: client ? `${client.firstName} ${client.lastName}` : "Unknown",
        };
      })
    );
  },
});

export const create = mutation({
  args: {
    clientId: v.id("clients"),
    programId: v.id("programs"),
    notes: v.optional(v.string()),
    priorityLevel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    if (!(await getStaffUser(ctx))) throw new Error("Not authenticated");

    // Check for duplicate: same client + program with active status
    const existing = await ctx.db
      .query("applications")
      .withIndex("by_clientId_programId", (q) =>
        q.eq("clientId", args.clientId).eq("programId", args.programId)
      )
      .collect();

    const activeStatuses = ["Applied", "Screening", "Waitlisted", "Enrolled", "Active"];
    const duplicate = existing.find((app) => activeStatuses.includes(app.status));
    if (duplicate) {
      throw new Error("Client already has an active application for this program");
    }

    const now = Date.now();
    const urgency = (args.priorityLevel as "Low" | "Medium" | "High" | "Critical") ?? "Medium";

    const id = await ctx.db.insert("applications", {
      clientId: args.clientId,
      programId: args.programId,
      status: "Applied",
      submittedAt: now,
      urgencyLevel: urgency,
      notes: args.notes,
      createdAt: now,
      updatedAt: now,
    });

    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();
    if (currentUser) {
      await ctx.db.insert("auditLogs", {
        userId: currentUser._id,
        action: "Create",
        entityType: "applications",
        entityId: id,
        details: "Application submitted",
        createdAt: now,
      });
    }

    return id;
  },
});

export const updateStatus = mutation({
  args: {
    id: v.id("applications"),
    status: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    if (!(await getStaffUser(ctx))) throw new Error("Not authenticated");

    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Application not found");

    const previousStatus = existing.status;
    const now = Date.now();
    const updates: Record<string, unknown> = {
      status: args.status as any,
      updatedAt: now,
    };

    if (args.notes !== undefined) updates.notes = args.notes;
    if (args.status === "Screening") updates.screeningCompletedAt = undefined;
    if (args.status === "Enrolled") updates.enrolledAt = now;
    if (args.status === "Completed" || args.status === "Discharged") updates.completedAt = now;

    await ctx.db.patch(args.id, updates);
    if (previousStatus !== args.status) {
      await queueStatusEmail(ctx, args.id, args.status as typeof existing.status);
    }

    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();
    if (currentUser) {
      await ctx.db.insert("auditLogs", {
        userId: currentUser._id,
        action: "StatusChange",
        entityType: "applications",
        entityId: args.id,
        previousValue: previousStatus,
        details: `Status changed from ${previousStatus} to ${args.status}`,
        createdAt: now,
      });
    }
  },
});

export const assignWorker = mutation({
  args: {
    id: v.id("applications"),
    assignedWorkerId: v.id("users"),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    if (!(await getStaffUser(ctx))) throw new Error("Not authenticated");

    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Application not found");

    await ctx.db.patch(args.id, {
      assignedWorkerId: args.assignedWorkerId,
      updatedAt: Date.now(),
    });

    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();
    const worker = await ctx.db.get(args.assignedWorkerId);
    if (currentUser) {
      await ctx.db.insert("auditLogs", {
        userId: currentUser._id,
        action: "Update",
        entityType: "applications",
        entityId: args.id,
        details: `Assigned worker: ${worker?.name ?? "Unknown"}`,
        createdAt: Date.now(),
      });
    }

    // Notify the assigned worker
    await ctx.db.insert("notifications", {
      userId: args.assignedWorkerId,
      type: "ApplicationReceived",
      title: "New Application Assigned",
      message: `You have been assigned a new application to review.`,
      link: `/applications/${args.id}`,
      isRead: false,
      relatedEntityId: args.id as string,
      createdAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("applications"),
    notes: v.optional(v.string()),
    priorityLevel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    if (!(await getStaffUser(ctx))) throw new Error("Not authenticated");

    const existing = await ctx.db.get(args.id);
    if (!existing) throw new Error("Application not found");

    const updates: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.notes !== undefined) updates.notes = args.notes;
    if (args.priorityLevel !== undefined) updates.urgencyLevel = args.priorityLevel as any;

    await ctx.db.patch(args.id, updates);

    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();
    if (currentUser) {
      await ctx.db.insert("auditLogs", {
        userId: currentUser._id,
        action: "Update",
        entityType: "applications",
        entityId: args.id,
        details: "Updated application",
        createdAt: Date.now(),
      });
    }
  },
});
// ─── Online applications ───────────────────────────────────────────────────

/**
 * Staff only: what the applicant told us on the public form, the consent they
 * agreed to, and records that may be the same person.
 */
export const getApplicantDetails = query({
  args: { id: v.id("applications") },
  handler: async (ctx, args) => {
    if (!(await getStaffUser(ctx))) return null;
    const app = await ctx.db.get(args.id);
    if (!app) return null;
    const client = await ctx.db.get(app.clientId);
    if (!client) return null;

    const consent = app.consentVersion !== undefined ? await getConsentVersion(ctx, app.consentVersion) : null;
    const consentText = consent ? (app.consentLanguage === "es" ? consent.textEs : consent.textEn) : null;

    // Possible duplicates: same phone, or same last name and birth date.
    const candidates = new Map<string, { _id: typeof client._id; name: string; createdAt: number; reason: string }>();
    if (client.phone && client.phone.replace(/\D/g, "").length >= 7) {
      const samePhone = await ctx.db
        .query("clients")
        .withIndex("by_phone", (q) => q.eq("phone", client.phone))
        .take(10);
      for (const c of samePhone) {
        if (c._id !== client._id) candidates.set(c._id, { _id: c._id, name: `${c.firstName} ${c.lastName}`, createdAt: c.createdAt, reason: "Same phone number" });
      }
    }
    const sameName = await ctx.db
      .query("clients")
      .withIndex("by_lastName", (q) => q.eq("lastName", client.lastName))
      .take(200);
    for (const c of sameName) {
      if (c._id !== client._id && c.dateOfBirth === client.dateOfBirth && !candidates.has(c._id)) {
        candidates.set(c._id, { _id: c._id, name: `${c.firstName} ${c.lastName}`, createdAt: c.createdAt, reason: "Same last name and birth date" });
      }
    }

    const draft = app.draftId ? await ctx.db.get(app.draftId) : null;
    return {
      source: app.source ?? "Staff",
      referenceNumber: app.referenceNumber ?? null,
      needs: app.applicantNeeds ?? [],
      statement: app.applicantStatement ?? null,
      eligibilityAtSubmit: app.eligibilityAtSubmit ?? null,
      consent: app.consentVersion !== undefined
        ? { version: app.consentVersion, acceptedAt: app.consentAcceptedAt ?? null, language: app.consentLanguage ?? "en", text: consentText }
        : null,
      preferredLanguage: client.preferredLanguage ?? null,
      canEmail: !!client.email && client.emailUpdates === true,
      infoRequestedAt: app.infoRequestedAt ?? null,
      infoLinkActive: !!(draft && draft.infoRequestedAt && draft.expiresAt > Date.now()),
      possibleDuplicates: Array.from(candidates.values()).slice(0, 5),
    };
  },
});

/**
 * Staff only: ask an online applicant for more information. Emails them a new
 * private link where they can add documents. Any older link stops working.
 */
export const requestMoreInfo = mutation({
  args: { id: v.id("applications") },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const app = await ctx.db.get(args.id);
    if (!app) throw userError("NOT_FOUND", "Application not found");
    const client = await ctx.db.get(app.clientId);
    if (!client) throw userError("NOT_FOUND", "Client not found");
    if (!client.email || client.emailUpdates !== true) {
      throw userError("NO_EMAIL", "This applicant did not ask for email updates. Please call them instead.");
    }

    const now = Date.now();
    const token = generateToken();
    const tokenHash = await hashToken(token);
    const language = client.preferredLanguage ?? "en";
    const draft = app.draftId ? await ctx.db.get(app.draftId) : null;
    if (draft) {
      await ctx.db.patch(draft._id, { tokenHash, infoRequestedAt: now, updatedAt: now, expiresAt: now + DRAFT_LIFETIME_MS });
    } else {
      const draftId = await ctx.db.insert("applicationDrafts", {
        tokenHash,
        status: "submitted",
        language,
        step: 6,
        answers: {},
        referenceNumber: app.referenceNumber,
        clientId: client._id,
        applicationIds: [app._id],
        results: [],
        infoRequestedAt: now,
        createdAt: now,
        updatedAt: now,
        submittedAt: app.submittedAt,
        expiresAt: now + DRAFT_LIFETIME_MS,
      });
      await ctx.db.patch(app._id, { draftId });
    }
    await ctx.db.patch(app._id, { infoRequestedAt: now, lastApplicantEmailKind: "NeedsMoreInfo", updatedAt: now });
    await queueApplicantEmail(ctx, {
      kind: "NeedsMoreInfo",
      to: client.email,
      language,
      referenceNumber: app.referenceNumber,
      link: resumeUrl(token),
      applicationId: app._id,
      clientId: client._id,
    });
    await logAudit(ctx, {
      user,
      action: "Update",
      entityType: "applications",
      entityId: app._id,
      details: "Asked the applicant for more information by email",
    });
  },
});
