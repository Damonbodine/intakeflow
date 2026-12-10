"use client";

// Application page panels: the online application's answers, consent record,
// possible duplicate clients, eligibility checks and staff actions.

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { messageOf } from "@/lib/convex-error";
import { EligibilityBadge, EligibilityChecks } from "./eligibility-checks";

const NEED_LABELS: Record<string, string> = {
  housing: "Housing or rent",
  food: "Food",
  health: "Health care",
  mentalHealth: "Mental health",
  substanceUse: "Alcohol or drugs",
  employment: "Finding a job",
  education: "School or training",
  legal: "Legal help",
  childcare: "Child care",
  seniors: "Older adults",
  other: "Something else",
};

export function ApplicationEligibilityCard({ applicationId }: { applicationId: Id<"applications"> }) {
  const data = useQuery(api.eligibility.forApplication, { applicationId });
  if (data === undefined) return <Card><CardContent className="pt-6 text-sm text-muted-foreground">Loading eligibility...</CardContent></Card>;
  if (data === null) return null;
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Eligibility for {data.programName}</CardTitle>
          {data.hasRules && <EligibilityBadge status={data.status} />}
        </div>
        {data.hasRules && <p className="text-sm text-muted-foreground">{data.summary}</p>}
      </CardHeader>
      <CardContent className="space-y-3">
        <EligibilityChecks checks={data.checks} />
        {data.atSubmit && data.atSubmit !== data.status && (
          <p className="text-xs text-muted-foreground">
            When the applicant applied online, the result was <EligibilityBadge status={data.atSubmit} />. The rules or the client record have changed since then.
          </p>
        )}
        {data.hasRules && <p className="text-xs text-muted-foreground">{data.note} This is a first check; staff make the final decision.</p>}
      </CardContent>
    </Card>
  );
}

export function ApplicantDetailsCard({ applicationId }: { applicationId: Id<"applications"> }) {
  const details = useQuery(api.applications.getApplicantDetails, { id: applicationId });
  const requestMoreInfo = useMutation(api.applications.requestMoreInfo);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [showConsent, setShowConsent] = useState(false);

  if (details === undefined || details === null) return null;
  const online = details.source === "PublicForm";

  async function ask() {
    if (!window.confirm("Email the applicant a new private link to add documents? Any older link will stop working.")) return;
    setBusy(true);
    setMessage(null);
    try {
      await requestMoreInfo({ id: applicationId });
      setMessage({ ok: true, text: "Email queued. You can see it in the Outbox." });
    } catch (err) {
      setMessage({ ok: false, text: messageOf(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {details.possibleDuplicates.length > 0 && (
        <Card className="border-warning/50">
          <CardHeader>
            <CardTitle>Possible duplicate clients</CardTitle>
            <p className="text-sm text-muted-foreground">Online applications always create a new client. Check whether this person is already in the system.</p>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {details.possibleDuplicates.map((d) => (
                <li key={d._id}>
                  <Link href={`/clients/${d._id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {d.name}
                  </Link>{" "}
                  <span className="text-muted-foreground">
                    ({d.reason}, added {new Date(d.createdAt).toLocaleDateString()})
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{online ? "Online application" : "Application source"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Source</span>
            <span>{online ? "Public form" : "Entered by staff"}</span>
          </div>
          {details.referenceNumber && (
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Reference number</span>
              <span className="font-mono">{details.referenceNumber}</span>
            </div>
          )}
          {details.preferredLanguage && (
            <div className="flex justify-between gap-4">
              <span className="text-muted-foreground">Preferred language</span>
              <span>{details.preferredLanguage === "es" ? "Spanish" : "English"}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Email updates</span>
            <span>{details.canEmail ? "Yes, opted in" : "No"}</span>
          </div>
          {details.needs.length > 0 && (
            <div>
              <p className="text-muted-foreground">Needs</p>
              <p>{details.needs.map((n) => NEED_LABELS[n] ?? n).join(", ")}</p>
            </div>
          )}
          {details.statement && (
            <div>
              <p className="text-muted-foreground">In their words</p>
              <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3">{details.statement}</p>
            </div>
          )}
          {details.consent && (
            <div className="space-y-1">
              <p className="text-muted-foreground">
                Agreed to consent version {details.consent.version} in {details.consent.language === "es" ? "Spanish" : "English"}
                {details.consent.acceptedAt && ` on ${new Date(details.consent.acceptedAt).toLocaleString()}`}.
              </p>
              {details.consent.text && (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setShowConsent((s) => !s)}>
                    {showConsent ? "Hide the text they agreed to" : "Show the text they agreed to"}
                  </Button>
                  {showConsent && <p className="whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-xs">{details.consent.text}</p>}
                </>
              )}
            </div>
          )}
          {online && (
            <div className="space-y-2 border-t border-border pt-3">
              <p className="font-medium">Need more information?</p>
              {details.canEmail ? (
                <>
                  <p className="text-muted-foreground">
                    Sends the applicant an email, in their language, with a private link to add documents. The email has no personal details.
                    {details.infoRequestedAt && ` Last asked ${new Date(details.infoRequestedAt).toLocaleString()}${details.infoLinkActive ? " (link still active)" : " (link expired)"}.`}
                  </p>
                  <Button size="sm" onClick={() => void ask()} disabled={busy}>
                    {busy ? "Sending..." : "Ask for more information"}
                  </Button>
                </>
              ) : (
                <p className="text-muted-foreground">This applicant did not ask for email updates. Please call them.</p>
              )}
              {message && <p className={message.ok ? "text-success" : "text-destructive"}>{message.text}</p>}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const STATUS_CHOICES = [
  { value: "Screening", label: "Screening" },
  { value: "Rejected", label: "Declined" },
  { value: "Withdrawn", label: "Withdrawn" },
];

/** Simple status changes. Waitlisting and enrolling happen on the Waitlist and Enrollments pages. */
export function ApplicationStatusControl({ applicationId, status }: { applicationId: Id<"applications">; status: string }) {
  const updateStatus = useMutation(api.applications.updateStatus);
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choices = STATUS_CHOICES.filter((c) => c.value !== status);

  async function apply() {
    if (!next) return;
    setBusy(true);
    setError(null);
    try {
      await updateStatus({ id: applicationId, status: next });
      setNext("");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <select
        aria-label="Change status"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        className="h-8 rounded-lg border border-input bg-input/30 px-2"
      >
        <option value="">Change status...</option>
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <Button size="sm" onClick={() => void apply()} disabled={!next || busy}>
        {busy ? "Saving..." : "Save"}
      </Button>
      <span className="text-xs text-muted-foreground">Applicants who opted in get a short email when the status changes.</span>
      {error && <span className="text-destructive">{error}</span>}
    </div>
  );
}
