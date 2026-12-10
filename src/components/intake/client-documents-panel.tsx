"use client";

// Staff view of a client's documents: list, open (logged), upload, delete.

import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { DOCUMENT_TYPES } from "@convex/lib/intakeAnswers";
import { FileText, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/convex-error";

const TYPE_LABELS: Record<string, string> = { id: "ID", income: "Proof of income", address: "Proof of address", other: "Other" };
const EXT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
};
const MAX_BYTES = 10 * 1024 * 1024;

function size(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function ClientDocumentsPanel({
  clientId,
  applicationId,
  canDelete,
}: {
  clientId: Id<"clients">;
  applicationId?: Id<"applications">;
  canDelete: boolean;
}) {
  const docs = useQuery(api.documents.listForClient, { clientId });
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const attach = useMutation(api.documents.attach);
  const getDownloadUrl = useMutation(api.documents.getDownloadUrl);
  const remove = useMutation(api.documents.remove);
  const fileInput = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState<string>("id");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const contentType = EXT_TYPES[ext] && (!file.type || file.type === "application/octet-stream") ? EXT_TYPES[ext] : file.type;
    if (!Object.values(EXT_TYPES).includes(contentType)) return setError("Only PDF, JPG, PNG or HEIC files can be added.");
    if (file.size > MAX_BYTES) return setError("That file is over 10 MB.");
    setBusy(true);
    try {
      const url = await generateUploadUrl();
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": contentType }, body: file });
      if (!res.ok) throw new Error("upload failed");
      const { storageId } = (await res.json()) as { storageId: string };
      await attach({ clientId, applicationId, storageId, fileName: file.name, documentType: docType });
    } catch (err) {
      setError(messageOf(err, "The upload did not work. Please try again."));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function open(documentId: Id<"applicationDocuments">) {
    setError(null);
    // Open the tab first so pop-up blockers allow it, then point it at the file.
    const tab = window.open("about:blank", "_blank");
    try {
      const url = await getDownloadUrl({ documentId });
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch (err) {
      tab?.close();
      setError(messageOf(err));
    }
  }

  async function del(documentId: Id<"applicationDocuments">, name: string) {
    if (!window.confirm(`Delete "${name}"? This can't be undone.`)) return;
    try {
      await remove({ documentId });
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Documents</CardTitle>
        <p className="text-sm text-muted-foreground">Opening a document is recorded in the audit log.</p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {docs === undefined ? (
          <p className="text-muted-foreground">Loading...</p>
        ) : docs.length === 0 ? (
          <p className="text-muted-foreground">No documents yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {docs.map((d) => (
              <li key={d._id} className="flex flex-wrap items-center gap-3 py-2">
                <FileText className="size-4 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{d.fileName}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.documentTypeLabel} · {size(d.size)} · {d.uploadedBy === "Applicant" ? "From applicant" : "From staff"} ·{" "}
                    {new Date(d.createdAt).toLocaleDateString()}
                    {d.verification === "pending" && " · Checking file"}
                    {d.verification === "rejected" && " · Rejected: not a valid file"}
                  </p>
                </div>
                {d.verification !== "rejected" && (
                  <Button size="sm" variant="outline" onClick={() => void open(d._id)}>
                    Open
                  </Button>
                )}
                {canDelete && (
                  <Button size="sm" variant="destructive" onClick={() => void del(d._id, d.fileName)}>
                    Delete
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <select
            aria-label="Document type"
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="h-8 rounded-lg border border-input bg-input/30 px-2 text-sm"
          >
            {DOCUMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
          <Button size="sm" onClick={() => fileInput.current?.click()} disabled={busy}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {busy ? "Uploading..." : "Upload document"}
          </Button>
          <span className="text-xs text-muted-foreground">PDF, JPG, PNG or HEIC, up to 10 MB.</span>
        </div>
        {error && <p className="text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
