"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EligibilityBadge, EligibilityChecks } from "./eligibility-checks";

/** Client page: eligibility for each program applied to, and other open programs that may fit. */
export function ClientEligibilityCard({ clientId }: { clientId: Id<"clients"> }) {
  const data = useQuery(api.eligibility.forClient, { clientId });
  if (data === undefined) return <Card><CardContent className="pt-6 text-sm text-muted-foreground">Loading eligibility...</CardContent></Card>;
  if (data === null) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Program eligibility</CardTitle>
        <p className="text-sm text-muted-foreground">
          A first check against each program&apos;s rules. Staff make the final decision.
          {!data.incomeKnown && " This client has no yearly income on file, so income rules show as \"can't tell\"."}
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {data.applied.length === 0 && data.suggestions.length === 0 && (
          <p className="text-sm text-muted-foreground">No applications yet, and no other programs with rules to check.</p>
        )}
        {data.applied.length > 0 && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold">Applied</h3>
            {data.applied.map((r) => (
              <div key={r.applicationId} className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/applications/${r.applicationId}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {r.programName}
                  </Link>
                  {r.checks.length > 0 && <EligibilityBadge status={r.status} />}
                </div>
                <EligibilityChecks checks={r.checks} />
              </div>
            ))}
          </section>
        )}
        {data.suggestions.length > 0 && (
          <section className="space-y-4">
            <h3 className="text-sm font-semibold">Other programs this client may qualify for</h3>
            {data.suggestions.map((r) => (
              <div key={r.programId} className="space-y-2 rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/programs/${r.programId}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {r.programName}
                  </Link>
                  <EligibilityBadge status={r.status} />
                </div>
                <EligibilityChecks checks={r.checks} />
              </div>
            ))}
          </section>
        )}
        <p className="text-xs text-muted-foreground">{data.note}</p>
      </CardContent>
    </Card>
  );
}
