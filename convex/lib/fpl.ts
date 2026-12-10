// Federal Poverty Level (FPL) table used by program income rules.
//
// UPDATE EVERY JANUARY. HHS publishes new poverty guidelines each year,
// usually in mid to late January. Change `year`, `base` and
// `perAdditionalPerson` below to the new "48 contiguous states and the
// District of Columbia" values, then rerun scripts/test-eligibility.mjs.
//
// Alaska and Hawaii have their own, higher guidelines. They are NOT
// supported here: an agency serving those states must replace these numbers.

export const FPL_TABLE = {
  year: 2025,
  region: "48 contiguous states and the District of Columbia",
  /** Yearly guideline for a household of one person. */
  base: 15_650,
  /** Added for each person after the first. */
  perAdditionalPerson: 5_500,
  source: "U.S. Department of Health and Human Services, 2025 poverty guidelines",
} as const;

/** The yearly poverty guideline for a household, or null for a size that isn't a whole number of at least 1. */
export function fplForHouseholdSize(householdSize: number): number | null {
  if (!Number.isInteger(householdSize) || householdSize < 1) return null;
  return FPL_TABLE.base + FPL_TABLE.perAdditionalPerson * (householdSize - 1);
}

/** The yearly income limit for a household at a percent of FPL, in whole dollars (rounded down). */
export function incomeLimitFor(householdSize: number, percentOfFpl: number): number | null {
  const fpl = fplForHouseholdSize(householdSize);
  if (fpl === null || !Number.isFinite(percentOfFpl) || percentOfFpl <= 0) return null;
  // Integer math in cents keeps 138% of 15,650 exact.
  return Math.floor((fpl * Math.round(percentOfFpl * 100)) / 10_000);
}
