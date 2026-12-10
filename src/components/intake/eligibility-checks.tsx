"use client";

import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type CheckRow = { rule: string; result: "pass" | "fail" | "unknown"; label: string; reason: string };
export type EligibilityStatus = "eligible" | "likely_eligible" | "not_eligible";

const STATUS_TEXT: Record<EligibilityStatus, string> = {
  eligible: "Eligible",
  likely_eligible: "Likely eligible",
  not_eligible: "Not eligible",
};

export function EligibilityBadge({ status }: { status: EligibilityStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        status === "eligible" && "bg-success/15 text-success",
        status === "likely_eligible" && "bg-info/15 text-info",
        status === "not_eligible" && "bg-destructive/15 text-destructive"
      )}
    >
      {STATUS_TEXT[status]}
    </span>
  );
}

/** Each rule with its pass, fail or "can't tell" result and the plain-language reason. */
export function EligibilityChecks({ checks }: { checks: CheckRow[] }) {
  if (checks.length === 0) return <p className="text-sm text-muted-foreground">This program has no eligibility rules yet.</p>;
  return (
    <ul className="space-y-2">
      {checks.map((c, i) => {
        const Icon = c.result === "pass" ? CheckCircle2 : c.result === "fail" ? XCircle : CircleHelp;
        return (
          <li key={`${c.rule}-${i}`} className="flex items-start gap-2 text-sm">
            <Icon
              className={cn(
                "mt-0.5 size-4 shrink-0",
                c.result === "pass" && "text-success",
                c.result === "fail" && "text-destructive",
                c.result === "unknown" && "text-muted-foreground"
              )}
              aria-label={c.result === "pass" ? "Passes" : c.result === "fail" ? "Does not pass" : "Not enough information"}
            />
            <span>
              <span className="font-medium">{c.label}:</span> {c.reason}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
