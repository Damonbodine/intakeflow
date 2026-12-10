"use client";

// Program page: eligibility rules, the dollar limits they mean, and the
// public application link. Admins and program managers can edit.

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { HOUSING_STATUSES } from "@convex/lib/intakeAnswers";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { messageOf } from "@/lib/convex-error";
import { useOrigin } from "@/lib/use-origin";

type Rules = {
  incomeLimitPercentFpl?: number;
  minAge?: number;
  maxAge?: number;
  zipCodes?: string[];
  counties?: string[];
  requireDependents?: boolean;
  requireVeteran?: boolean;
  requireDisability?: boolean;
  housingStatuses?: string[];
};

const HOUSING_LABELS: Record<string, string> = {
  Housed: "Housed",
  AtRisk: "At risk of losing housing",
  Homeless: "Homeless",
  Transitional: "Transitional housing",
  Shelter: "Shelter",
};

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function wholeOrUndefined(text: string): number | undefined | "bad" {
  const t = text.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isInteger(n) ? n : "bad";
}

function splitList(text: string): string[] | undefined {
  const items = text
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}

function RulesForm({ programId, rules, canEdit }: { programId: Id<"programs">; rules: Rules | null; canEdit: boolean }) {
  const updateRules = useMutation(api.eligibility.updateRules);
  const [income, setIncome] = useState(rules?.incomeLimitPercentFpl?.toString() ?? "");
  const [minAge, setMinAge] = useState(rules?.minAge?.toString() ?? "");
  const [maxAge, setMaxAge] = useState(rules?.maxAge?.toString() ?? "");
  const [zips, setZips] = useState((rules?.zipCodes ?? []).join(", "));
  const [counties, setCounties] = useState((rules?.counties ?? []).join(", "));
  const [requireDependents, setRequireDependents] = useState(!!rules?.requireDependents);
  const [requireVeteran, setRequireVeteran] = useState(!!rules?.requireVeteran);
  const [requireDisability, setRequireDisability] = useState(!!rules?.requireDisability);
  const [housing, setHousing] = useState<string[]>(rules?.housingStatuses ?? []);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    const pct = wholeOrUndefined(income);
    const lo = wholeOrUndefined(minAge);
    const hi = wholeOrUndefined(maxAge);
    if (pct === "bad" || lo === "bad" || hi === "bad") {
      setMessage({ ok: false, text: "Income limit and ages must be whole numbers." });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await updateRules({
        programId,
        rules: {
          incomeLimitPercentFpl: pct,
          minAge: lo,
          maxAge: hi,
          zipCodes: splitList(zips),
          counties: splitList(counties),
          requireDependents: requireDependents || undefined,
          requireVeteran: requireVeteran || undefined,
          requireDisability: requireDisability || undefined,
          housingStatuses: housing.length ? housing : undefined,
        },
      });
      setMessage({ ok: true, text: "Rules saved." });
    } catch (err) {
      setMessage({ ok: false, text: messageOf(err) });
    } finally {
      setSaving(false);
    }
  }

  const check = (label: string, value: boolean, onChange: (v: boolean) => void) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={value} disabled={!canEdit} onChange={(e) => onChange(e.target.checked)} className="size-4" />
      {label}
    </label>
  );

  return (
    <fieldset disabled={!canEdit || saving} className="space-y-5">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="rule-income">Income limit (% of poverty guideline)</Label>
          <Input id="rule-income" inputMode="numeric" placeholder="e.g. 200" value={income} onChange={(e) => setIncome(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rule-min-age">Minimum age</Label>
          <Input id="rule-min-age" inputMode="numeric" value={minAge} onChange={(e) => setMinAge(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rule-max-age">Maximum age</Label>
          <Input id="rule-max-age" inputMode="numeric" value={maxAge} onChange={(e) => setMaxAge(e.target.value)} />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="rule-zips">ZIP codes served</Label>
          <Textarea id="rule-zips" placeholder="e.g. 90001, 90002" value={zips} onChange={(e) => setZips(e.target.value)} />
          <p className="text-xs text-muted-foreground">Separate with commas. Leave both ZIP and county empty to serve everyone.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rule-counties">Counties served</Label>
          <Textarea id="rule-counties" placeholder="e.g. Example County" value={counties} onChange={(e) => setCounties(e.target.value)} />
          <p className="text-xs text-muted-foreground">An applicant passes if either their ZIP or their county is listed.</p>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Required household facts</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {check("Has children or dependents", requireDependents, setRequireDependents)}
          {check("Veteran", requireVeteran, setRequireVeteran)}
          {check("Has a disability", requireDisability, setRequireDisability)}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Housing situations served (none checked means all)</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {HOUSING_STATUSES.map((h) =>
            check(HOUSING_LABELS[h] ?? h, housing.includes(h), (on) => setHousing((prev) => (on ? [...prev, h] : prev.filter((x) => x !== h))))
          )}
        </div>
      </div>
      {canEdit && (
        <div className="flex items-center gap-3">
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Saving..." : "Save rules"}
          </Button>
          {message && <span className={message.ok ? "text-sm text-success" : "text-sm text-destructive"}>{message.text}</span>}
        </div>
      )}
      {!canEdit && <p className="text-sm text-muted-foreground">Only admins and program managers can change these rules.</p>}
    </fieldset>
  );
}

export function EligibilityRulesEditor({ programId, canEdit }: { programId: Id<"programs">; canEdit: boolean }) {
  const data = useQuery(api.eligibility.getRules, { programId });
  const setPublic = useMutation(api.eligibility.setPublicApplications);
  const origin = useOrigin();
  const [copied, setCopied] = useState<string | null>(null);
  const [publicError, setPublicError] = useState<string | null>(null);

  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading eligibility rules...</p>;
  if (data === null) return null;

  const link = `${origin}/apply/${programId}`;
  const embed = `<iframe src="${link}?embed=1" title="Apply for help" style="width:100%;min-height:900px;border:0"></iframe>`;
  const copy = (text: string, which: string) =>
    void navigator.clipboard.writeText(text).then(
      () => setCopied(which),
      () => setCopied(null)
    );

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Eligibility rules</CardTitle>
          <p className="text-sm text-muted-foreground">
            Applicants see a first check against these rules. Staff always make the final decision.
            {data.updatedAt && ` Last changed ${new Date(data.updatedAt).toLocaleString()}${data.updatedByName ? ` by ${data.updatedByName}` : ""}.`}
          </p>
        </CardHeader>
        <CardContent>
          <RulesForm key={data.updatedAt ?? "none"} programId={programId} rules={data.rules} canEdit={canEdit} />
        </CardContent>
      </Card>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Income limits</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {data.incomeLimits.length === 0 ? (
              <p className="text-muted-foreground">No income limit set.</p>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="pb-1 font-normal">Household size</th>
                    <th className="pb-1 text-right font-normal">Yearly income up to</th>
                  </tr>
                </thead>
                <tbody>
                  {data.incomeLimits.map((r) => (
                    <tr key={r.size}>
                      <td>{r.size}</td>
                      <td className="text-right tabular-nums">{r.limit === null ? "n/a" : money(r.limit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="text-xs text-muted-foreground">{data.note}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Online applications</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={data.publicSwitch}
                disabled={!canEdit}
                onChange={(e) => {
                  setPublicError(null);
                  setPublic({ programId, accepts: e.target.checked }).catch((err) => setPublicError(messageOf(err)));
                }}
              />
              Show this program on the public form
            </label>
            {publicError && <p className="text-destructive">{publicError}</p>}
            {!data.acceptsPublicApplications && (
              <p className="text-muted-foreground">Not shown right now. Only Active or Full programs with this box checked appear on the form.</p>
            )}
            <div className="space-y-1">
              <p className="font-medium">Link to apply</p>
              <code className="block break-all rounded bg-muted p-2 text-xs">{link}</code>
              <Button size="sm" variant="outline" onClick={() => copy(link, "link")}>
                {copied === "link" ? "Copied" : "Copy link"}
              </Button>
            </div>
            <div className="space-y-1">
              <p className="font-medium">Embed on your website</p>
              <code className="block break-all rounded bg-muted p-2 text-xs">{embed}</code>
              <Button size="sm" variant="outline" onClick={() => copy(embed, "embed")}>
                {copied === "embed" ? "Copied" : "Copy embed code"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
