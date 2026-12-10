// Turn stored records into the facts the eligibility check needs, and map a
// household income to the existing incomeLevel buckets.

import { Doc } from "../_generated/dataModel";
import { ApplicantFacts, EligibilityRules } from "./eligibility";
import { fplForHouseholdSize } from "./fpl";
import { annualIncomeFrom, DraftAnswers, parseIsoDate } from "./intakeAnswers";

export function factsFromAnswers(answers: DraftAnswers): ApplicantFacts {
  return {
    dateOfBirth: parseIsoDate(answers.dateOfBirth),
    householdSize: answers.householdSize ?? null,
    annualIncome: annualIncomeFrom(answers),
    zipCode: answers.zipCode ?? null,
    county: answers.county ?? null,
    hasDependents: answers.hasDependents ?? null,
    isVeteran: answers.isVeteran ?? null,
    hasDisability: answers.hasDisability ?? null,
    housingStatus: answers.housingStatus ?? null,
  };
}

export function factsFromClient(client: Doc<"clients">): ApplicantFacts {
  return {
    dateOfBirth: client.dateOfBirth,
    householdSize: client.householdSize,
    // Older records only have the income bucket, which is too coarse for a
    // percent-of-poverty check, so income stays unknown for them.
    annualIncome: client.annualIncome ?? null,
    zipCode: client.zipCode ?? null,
    county: client.county ?? null,
    hasDependents: client.hasDependents ?? null,
    isVeteran: client.veteranStatus,
    hasDisability: client.disabilityStatus,
    housingStatus: client.housingStatus,
  };
}

export function rulesOf(program: Doc<"programs">): EligibilityRules | null {
  const r = program.eligibilityRules;
  if (!r) return null;
  return {
    incomeLimitPercentFpl: r.incomeLimitPercentFpl,
    minAge: r.minAge,
    maxAge: r.maxAge,
    zipCodes: r.zipCodes,
    counties: r.counties,
    requireDependents: r.requireDependents,
    requireVeteran: r.requireVeteran,
    requireDisability: r.requireDisability,
    housingStatuses: r.housingStatuses,
  };
}

/** Income bucket for the existing clients.incomeLevel field, from percent of poverty. */
export function incomeLevelFor(annualIncome: number, householdSize: number): Doc<"clients">["incomeLevel"] {
  if (annualIncome <= 0) return "NoIncome";
  const fpl = fplForHouseholdSize(householdSize);
  if (!fpl) return "LowIncome";
  const pct = (annualIncome / fpl) * 100;
  if (pct < 100) return "BelowPoverty";
  if (pct < 200) return "LowIncome";
  if (pct < 400) return "ModerateIncome";
  return "AboveModerate";
}

/** Programs that take public applications: Active or Full, unless switched off. */
export function isPublicProgram(program: Doc<"programs">): boolean {
  return (program.status === "Active" || program.status === "Full") && program.acceptsPublicApplications !== false;
}
