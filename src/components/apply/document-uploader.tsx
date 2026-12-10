"use client";

import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { CheckCircle2, FileText, Loader2, Trash2, XCircle } from "lucide-react";
import { DOCUMENT_TYPES } from "@convex/lib/intakeAnswers";
import { errorMessage, IntakeText } from "@/lib/i18n/intake";
import { inputClass } from "./fields";
import { cn } from "@/lib/utils";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPE_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
};
const ALLOWED = new Set(Object.values(TYPE_BY_EXTENSION));

export type ApplicantDocument = {
  _id: string;
  fileName: string;
  documentType: string;
  size: number;
  verification: "pending" | "verified" | "rejected";
};

/** Upload files to an application, tied to its resume token. */
export function DocumentUploader({
  token,
  documents,
  t,
  canRemove,
}: {
  token: string;
  documents: ApplicantDocument[];
  t: IntakeText;
  canRemove: boolean;
}) {
  const generateUploadUrl = useMutation(api.publicIntake.generateUploadUrl);
  const attach = useMutation(api.publicIntake.attachDocument);
  const remove = useMutation(api.publicIntake.removeDocument);
  const [docType, setDocType] = useState<string>("id");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setError(null);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const contentType = ALLOWED.has(file.type) ? file.type : TYPE_BY_EXTENSION[ext];
    if (!contentType) return setError(t.documents.wrongType);
    if (file.size > MAX_BYTES) return setError(t.documents.tooBig);
    setBusy(true);
    try {
      const url = await generateUploadUrl({ token });
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": contentType }, body: file });
      if (!res.ok) throw new Error("upload failed");
      const { storageId } = (await res.json()) as { storageId: string };
      await attach({ token, storageId, fileName: file.name.slice(0, 200), documentType: docType });
    } catch (err) {
      const { message } = errorMessage(t, err);
      setError(err instanceof Error && err.message === "upload failed" ? t.documents.failed : message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <h3 className="text-base font-semibold">{t.documents.title}</h3>
      <p className="text-sm text-muted-foreground">{t.documents.help}</p>

      {documents.length > 0 && (
        <ul className="space-y-2">
          {documents.map((d) => (
            <li key={d._id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
              <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{d.fileName}</p>
                <p className="text-xs text-muted-foreground">{t.options.documentType[d.documentType] ?? d.documentType}</p>
              </div>
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-xs",
                  d.verification === "rejected" ? "text-destructive" : d.verification === "verified" ? "text-success" : "text-muted-foreground"
                )}
              >
                {d.verification === "rejected" ? (
                  <XCircle className="size-4" aria-hidden />
                ) : d.verification === "verified" ? (
                  <CheckCircle2 className="size-4" aria-hidden />
                ) : (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                )}
                {d.verification === "rejected" ? t.documents.rejected : d.verification === "verified" ? t.documents.ok : t.documents.checking}
              </span>
              {canRemove && (
                <button
                  type="button"
                  onClick={() => void remove({ token, documentId: d._id })}
                  className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-muted"
                  aria-label={`${t.documents.remove}: ${d.fileName}`}
                >
                  <Trash2 className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1">
          <label htmlFor="doc-type" className="text-sm font-medium">
            {t.documents.type}
          </label>
          <select id="doc-type" value={docType} onChange={(e) => setDocType(e.target.value)} className={inputClass}>
            {DOCUMENT_TYPES.map((d) => (
              <option key={d} value={d}>
                {t.options.documentType[d]}
              </option>
            ))}
          </select>
        </div>
        <label
          className={cn(
            "inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-medium text-primary-foreground hover:bg-primary/85",
            busy && "pointer-events-none opacity-60"
          )}
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {busy ? t.documents.uploading : t.documents.choose}
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
