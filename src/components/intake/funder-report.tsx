"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { messageOf } from "@/lib/convex-error";

type Cell = { label: string; count: number | null };

const DAY = 86_400_000;

function isoToday() {
  return new Date().toISOString().slice(0, 10);
}
function isoYearStart() {
  return `${new Date().getUTCFullYear()}-01-01`;
}
/** Start of the first day to the end of the last day, in UTC. */
function range(start: string, end: string) {
  const s = Date.parse(`${start}T00:00:00Z`);
  const e = Date.parse(`${end}T00:00:00Z`) + DAY - 1;
  return Number.isFinite(s) && Number.isFinite(e) && e >= s ? { start: s, end: e } : null;
}

function CountTable({ title, rows }: { title: string; rows: Cell[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one in this period.</p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b border-border last:border-0">
                  <td className="py-1.5">{r.label}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.count === null ? <span className="text-muted-foreground">fewer than 5</span> : r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

export function FunderReport() {
  const [start, setStart] = useState(isoYearStart);
  const [end, setEnd] = useState(isoToday);
  const [programId, setProgramId] = useState("");
  const [suppress, setSuppress] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const programs = useQuery(api.programs.list, {});
  const r = range(start, end);
  const args = r ? { ...r, programId: programId ? (programId as Id<"programs">) : undefined, suppressSmallCells: suppress } : null;
  const report = useQuery(api.funderReports.unduplicated, args && args.end - args.start <= 5 * 366 * DAY ? args : "skip");
  const exportCsv = useMutation(api.funderReports.exportCsv);

  async function download() {
    if (!args) return;
    setExporting(true);
    setError(null);
    try {
      const { filename, csv } = await exportCsv(args);
      // A byte-order mark so Excel opens accented names correctly.
      const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4 pt-6">
          <div className="space-y-1.5">
            <Label htmlFor="r-start">From</Label>
            <Input id="r-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="r-end">To</Label>
            <Input id="r-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="r-program">Program</Label>
            <select
              id="r-program"
              value={programId}
              onChange={(e) => setProgramId(e.target.value)}
              className="h-8 rounded-lg border border-input bg-input/30 px-2 text-sm"
            >
              <option value="">All programs</option>
              {(programs ?? []).map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex h-8 items-center gap-2 text-sm">
            <input type="checkbox" className="size-4" checked={suppress} onChange={(e) => setSuppress(e.target.checked)} />
            Hide counts under 5
          </label>
          <Button onClick={() => void download()} disabled={!args || exporting}>
            {exporting ? "Preparing..." : "Download CSV"}
          </Button>
        </CardContent>
      </Card>
      {!r && <p className="text-sm text-destructive">Please choose a start date before the end date.</p>}
      {r && r.end - r.start > 5 * 366 * DAY && <p className="text-sm text-destructive">Please choose a range of 5 years or less.</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">
        &quot;Served&quot; means enrolled at any time in the period. Demographics describe the people served. Downloads are recorded in the audit log.
        Online applications create new client records, so check for duplicate clients before reporting.
      </p>

      {report === undefined && args && <p className="text-muted-foreground">Loading...</p>}
      {report && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Unique clients served", report.uniqueClientsServed],
              ["Enrollments in period", report.enrollmentsInPeriod],
              ["Unique applicants", report.uniqueApplicants],
              ["Applications", report.applicationsInPeriod],
              ["Online applications", report.onlineApplications],
            ].map(([label, value]) => (
              <Card key={label}>
                <CardContent className="pt-6">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-bold tabular-nums">{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <CountTable title="Unique clients by program" rows={report.byProgram} />
            {report.breakdowns.map((b) => (
              <CountTable key={b.key} title={b.title} rows={b.rows} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
