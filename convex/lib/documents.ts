// Rules for uploaded documents. Both the browser and the server check them;
// the server's checks are the ones that count.

import { MutationCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import { DOCUMENT_TYPES } from "./intakeAnswers";
import { cleanText, userError } from "./intake";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENTS_PER_DRAFT = 10;
export const ALLOWED_CONTENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/heic", "image/heif"] as const;

export type FileKind = "pdf" | "jpeg" | "png" | "heic";

/** What the first bytes of a file say it is, or null if it isn't an allowed kind. */
export function sniffFileKind(bytes: Uint8Array): FileKind | null {
  const startsWith = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (startsWith([0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  // ISO base media: bytes 4..7 are "ftyp", then a brand.
  if (startsWith([0x66, 0x74, 0x79, 0x70], 4)) {
    const brand = String.fromCharCode(...bytes.slice(8, 12));
    if (["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1", "heif"].includes(brand)) return "heic";
  }
  return null;
}

/** File name to keep: no path, no control characters, at most 120 characters. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = cleanText(base, 120).replace(/[<>:"|?*]/g, "_");
  return cleaned || "document";
}

export function cleanDocumentType(raw: string): string {
  return (DOCUMENT_TYPES as readonly string[]).includes(raw) ? raw : "other";
}

/**
 * Check a just-uploaded file's size and declared type from storage metadata.
 * Deletes the file and throws if it breaks a rule. Returns the storage id and
 * metadata if it is fine.
 */
export async function checkUploadedFile(ctx: MutationCtx, rawStorageId: string) {
  const storageId = ctx.db.system.normalizeId("_storage", rawStorageId);
  if (!storageId) throw userError("INVALID_FILE", "We could not find that file. Please try again.");
  const meta = await ctx.db.system.get(storageId);
  if (!meta) throw userError("INVALID_FILE", "We could not find that file. Please try again.");

  const already = await ctx.db
    .query("applicationDocuments")
    .withIndex("by_storageId", (q) => q.eq("storageId", storageId))
    .first();
  if (already) throw userError("INVALID_FILE", "That file is already attached.");

  const contentType = (meta.contentType ?? "").toLowerCase().split(";")[0].trim();
  if (meta.size > MAX_DOCUMENT_BYTES) {
    await ctx.storage.delete(storageId);
    throw userError("FILE_TOO_BIG", "That file is too big. The limit is 10 MB.");
  }
  if (meta.size === 0 || !(ALLOWED_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    await ctx.storage.delete(storageId);
    throw userError("FILE_TYPE", "Please upload a PDF, JPG, PNG or HEIC file.");
  }
  return { storageId: storageId as Id<"_storage">, size: meta.size, contentType };
}
