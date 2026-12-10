"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { messageOf } from "@/lib/convex-error";
import { cn } from "@/lib/utils";

const KIND_LABELS: Record<string, string> = {
  ResumeLink: "Resume link",
  ApplicationReceived: "Application received",
  NeedsMoreInfo: "Needs more info",
  Approved: "Approved",
  Waitlisted: "Waitlisted",
  Declined: "Declined",
};

const STATUS_STYLES: Record<string, string> = {
  queued: "bg-info/15 text-info",
  sending: "bg-info/15 text-info",
  sent: "bg-success/15 text-success",
  logged: "bg-muted text-muted-foreground",
  failed: "bg-destructive/15 text-destructive",
};

function Preview({ id, onClose }: { id: Id<"outbox">; onClose: () => void }) {
  const msg = useQuery(api.emails.get, { id });
  if (msg === undefined) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (msg === null) return null;
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle>{msg.subject}</CardTitle>
            <p className="text-sm text-muted-foreground">To {msg.to} · {msg.language === "es" ? "Spanish" : "English"}</p>
          </div>
          <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {msg.error && <p className="text-sm text-destructive">Last error: {msg.error}</p>}
        {/* Rendered in a sandbox with no scripts, forms or same-origin access. */}
        <iframe title="Email preview" sandbox="" srcDoc={msg.html} className="h-[520px] w-full rounded-lg border border-border bg-white" />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Plain-text version</summary>
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-xs">{msg.text}</pre>
        </details>
      </CardContent>
    </Card>
  );
}

export function OutboxTable() {
  const data = useQuery(api.emails.list);
  const retry = useMutation(api.emails.retry);
  const [selected, setSelected] = useState<Id<"outbox"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (data === undefined) return <p className="text-muted-foreground">Loading...</p>;

  return (
    <div className="space-y-6">
      {!data.providerConfigured && (
        <div className="rounded-lg border border-warning/50 bg-warning/10 p-4 text-sm">
          Email is not connected yet, so messages are saved here as &quot;logged&quot; and not sent. To send them, set RESEND_API_KEY,
          EMAIL_FROM and SITE_URL in the Convex environment.
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {selected && <Preview id={selected} onClose={() => setSelected(null)} />}
      <Card>
        <CardContent className="pt-6">
          {data.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No emails yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Created</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((row) => (
                  <TableRow key={row._id}>
                    <TableCell className="whitespace-nowrap">{new Date(row._creationTime).toLocaleString()}</TableCell>
                    <TableCell>{KIND_LABELS[row.kind] ?? row.kind}</TableCell>
                    <TableCell className="max-w-56 truncate">{row.to}</TableCell>
                    <TableCell>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS_STYLES[row.status])}>{row.status}</span>
                      {row.attempts > 1 && <span className="ml-2 text-xs text-muted-foreground">{row.attempts} tries</span>}
                    </TableCell>
                    <TableCell className="space-x-2 text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelected(row._id)}>View</Button>
                      {data.canRetry && data.providerConfigured && (row.status === "failed" || row.status === "logged") && (
                        <Button
                          size="sm"
                          onClick={() => {
                            setError(null);
                            retry({ id: row._id }).catch((err) => setError(messageOf(err)));
                          }}
                        >
                          Send again
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
