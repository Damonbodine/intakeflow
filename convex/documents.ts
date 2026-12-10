import { internalAction, internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Doc } from "./_generated/dataModel";
import { getStaffUser, requireRole, STAFF_ROLES } from "./authHelpers";
import { checkUploadedFile, cleanDocumentType, cleanFileName, sniffFileKind } from "./lib/documents";
import { logAudit, userError } from "./lib/intake";

// Every uploaded file is checked by its first bytes after upload. A file whose
// bytes are not a PDF, JPEG, PNG or HEIC is deleted, whatever type it claimed.
export const verify = internalAction({
  args: { documentId: v.id("applicationDocuments"), storageId: v.id("_storage") },
  handler: async (ctx, args): Promise<void> => {
    const blob = await ctx.storage.get(args.storageId);
    if (!blob) {
      await ctx.runMutation(internal.documents.setVerification, { documentId: args.documentId, ok: false });
      return;
    }
    const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
    const kind = sniffFileKind(head);
    await ctx.runMutation(internal.documents.setVerification, { documentId: args.documentId, ok: kind !== null });
  },
});

export const setVerification = internalMutation({
  args: { documentId: v.id("applicationDocuments"), ok: v.boolean() },
  handler: async (ctx, args): Promise<void> => {
    const doc = await ctx.db.get(args.documentId);
    if (!doc) return;
    if (args.ok) {
      await ctx.db.patch(doc._id, { verification: "verified" });
      return;
    }
    await ctx.storage.delete(doc.storageId).catch(() => undefined);
    await ctx.db.patch(doc._id, { verification: "rejected" });
  },
});

const TYPE_LABELS: Record<string, string> = {
  id: "ID",
  income: "Proof of income",
  address: "Proof of address",
  other: "Other",
};

function toRow(doc: Doc<"applicationDocuments">) {
  return {
    _id: doc._id,
    fileName: doc.fileName,
    contentType: doc.contentType,
    size: doc.size,
    documentType: doc.documentType,
    documentTypeLabel: TYPE_LABELS[doc.documentType] ?? "Other",
    uploadedBy: doc.uploadedBy,
    verification: doc.verification,
    applicationId: doc.applicationId,
    createdAt: doc.createdAt,
  };
}

/** Staff only: documents on a client's record (file names and types, no contents). */
export const listForClient = query({
  args: { clientId: v.id("clients") },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) return [];
    const docs = await ctx.db
      .query("applicationDocuments")
      .withIndex("by_clientId", (q) => q.eq("clientId", args.clientId))
      .order("desc")
      .take(100);
    return docs.map(toRow);
  },
});

/** Staff only: start a staff upload. */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, STAFF_ROLES);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Staff only: attach an uploaded file to a client (and optionally an application). */
export const attach = mutation({
  args: {
    clientId: v.id("clients"),
    applicationId: v.optional(v.id("applications")),
    storageId: v.string(),
    fileName: v.string(),
    documentType: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, STAFF_ROLES);
    if (args.fileName.length > 500 || args.documentType.length > 40) throw userError("INVALID", "Invalid file details.");
    const client = await ctx.db.get(args.clientId);
    if (!client) throw userError("NOT_FOUND", "Client not found.");
    if (args.applicationId) {
      const app = await ctx.db.get(args.applicationId);
      if (!app || app.clientId !== args.clientId) throw userError("NOT_FOUND", "Application not found.");
    }
    const file = await checkUploadedFile(ctx, args.storageId);
    const now = Date.now();
    const id = await ctx.db.insert("applicationDocuments", {
      storageId: file.storageId,
      clientId: args.clientId,
      applicationId: args.applicationId,
      fileName: cleanFileName(args.fileName),
      contentType: file.contentType,
      size: file.size,
      documentType: cleanDocumentType(args.documentType),
      uploadedBy: "Staff",
      uploadedByUserId: user._id,
      verification: "pending",
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.documents.verify, { documentId: id, storageId: file.storageId });
    await logAudit(ctx, { user, action: "Create", entityType: "applicationDocuments", entityId: id, details: `Uploaded a document for client ${args.clientId}` });
    return id;
  },
});

/**
 * Staff only: a short-lived download link. Logged in the audit log as a view
 * of the client's record. The link itself works for anyone who has it, so it
 * is opened straight away and never stored.
 */
export const getDownloadUrl = mutation({
  args: { documentId: v.id("applicationDocuments") },
  handler: async (ctx, args): Promise<string> => {
    const user = await requireRole(ctx, STAFF_ROLES);
    const doc = await ctx.db.get(args.documentId);
    if (!doc || !doc.clientId) throw userError("NOT_FOUND", "Document not found.");
    if (doc.verification === "rejected") throw userError("REJECTED", "This file was removed because it was not a valid document.");
    const url = await ctx.storage.getUrl(doc.storageId);
    if (!url) throw userError("NOT_FOUND", "Document not found.");
    await logAudit(ctx, {
      user,
      action: "View",
      entityType: "applicationDocuments",
      entityId: doc._id,
      details: `Opened a document on client ${doc.clientId}`,
    });
    return url;
  },
});

/** Admins and program managers: delete a document and its file. */
export const remove = mutation({
  args: { documentId: v.id("applicationDocuments") },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, ["Admin", "ProgramManager"]);
    const doc = await ctx.db.get(args.documentId);
    if (!doc) return;
    await ctx.storage.delete(doc.storageId).catch(() => undefined);
    await ctx.db.delete(doc._id);
    await logAudit(ctx, {
      user,
      action: "Delete",
      entityType: "applicationDocuments",
      entityId: doc._id,
      details: `Deleted a document from client ${doc.clientId ?? "(none)"}`,
    });
  },
});

export type DocumentRow = ReturnType<typeof toRow>;
