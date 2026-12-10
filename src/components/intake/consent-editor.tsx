"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { messageOf } from "@/lib/convex-error";

function Editor({ initialEn, initialEs, currentVersion }: { initialEn: string; initialEs: string; currentVersion: number }) {
  const publish = useMutation(api.consent.publish);
  const [textEn, setTextEn] = useState(initialEn);
  const [textEs, setTextEs] = useState(initialEs);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = textEn !== initialEn || textEs !== initialEs;

  async function save() {
    if (!window.confirm(`Publish this as version ${currentVersion + 1}? New applicants will see it right away. Applicants with a form open will be asked to read it again.`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const v = await publish({ textEn, textEs });
      setMessage({ ok: true, text: `Published version ${v}.` });
    } catch (err) {
      setMessage({ ok: false, text: messageOf(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Edit (current version {currentVersion})</CardTitle>
        <p className="text-sm text-muted-foreground">
          Keep it short and plain. Update both languages together; have a native Spanish speaker check the Spanish.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="consent-en">English</Label>
            <Textarea id="consent-en" rows={14} maxLength={8000} value={textEn} onChange={(e) => setTextEn(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="consent-es">Spanish</Label>
            <Textarea id="consent-es" lang="es" rows={14} maxLength={8000} value={textEs} onChange={(e) => setTextEs(e.target.value)} />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={() => void save()} disabled={!changed || busy}>
            {busy ? "Publishing..." : "Publish new version"}
          </Button>
          {message && <span className={message.ok ? "text-sm text-success" : "text-sm text-destructive"}>{message.text}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

export function ConsentEditor() {
  const data = useQuery(api.consent.list);
  const user = useQuery(api.users.getCurrentUser);
  if (data === undefined) return <p className="text-muted-foreground">Loading...</p>;
  if (data === null) return null;
  const isAdmin = user?.role === "Admin";

  return (
    <div className="space-y-6">
      {isAdmin ? (
        <Editor key={data.current.version} initialEn={data.current.textEn} initialEs={data.current.textEs} currentVersion={data.current.version} />
      ) : (
        <p className="text-sm text-muted-foreground">Only admins can publish a new version.</p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>All versions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {data.versions.map((v) => (
            <details key={v.version} className="rounded-lg border border-border p-3 text-sm" open={!isAdmin && v.version === data.current.version}>
              <summary className="cursor-pointer">
                <span className="font-medium">Version {v.version}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {v.createdByName}
                  {v.createdAt > 0 && ` · ${new Date(v.createdAt).toLocaleString()}`}
                  {v.version === data.current.version && " · current"}
                </span>
              </summary>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                <p className="whitespace-pre-wrap">{v.textEn}</p>
                <p className="whitespace-pre-wrap" lang="es">{v.textEs}</p>
              </div>
            </details>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
