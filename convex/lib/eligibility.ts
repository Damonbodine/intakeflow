// Pure eligibility check: no database, no clock, no randomness. The same
// function runs on the public form's confirmation screen and on the staff
// pages, and scripts/test-eligibility.mjs tests it directly in Node.

import { FPL_TABLE, incomeLimitFor } from "./fpl";

export type EligibilityRules = {
  /** Highest household income allowed, as a percent of the Federal Poverty Level (e.g. 200). */
  incomeLimitPercentFpl?: number;
  minAge?: number;
  maxAge?: number;
  /** 5-digit ZIP codes served. */
  zipCodes?: string[];
  /** County names served. */
  counties?: string[];
  requireDependents?: boolean;
  requireVeteran?: boolean;
  requireDisability?: boolean;
  /** Housing situations the program serves (client housingStatus values). */
  housingStatuses?: string[];
};

/** What we know about the applicant. Missing facts give "unknown", never "fail". */
export type ApplicantFacts = {
  /** Date of birth as UTC midnight in ms. */
  dateOfBirth?: number | null;
  householdSize?: number | null;
  /** Yearly household income in dollars. 0 means no income. */
  annualIncome?: number | null;
  zipCode?: string | null;
  county?: string | null;
  hasDependents?: boolean | null;
  isVeteran?: boolean | null;
  hasDisability?: boolean | null;
  housingStatus?: string | null;
};

export type CheckResult = "pass" | "fail" | "unknown";
export type RuleKey = "income" | "age" | "serviceArea" | "dependents" | "veteran" | "disability" | "housing";
export type Bilingual = { en: string; es: string };

export type RuleCheck = {
  rule: RuleKey;
  result: CheckResult;
  label: Bilingual;
  reason: Bilingual;
};

export type EligibilityStatus = "eligible" | "likely_eligible" | "not_eligible";

export type EligibilityOutcome = {
  status: EligibilityStatus;
  checks: RuleCheck[];
  summary: Bilingual;
};

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

const HOUSING_LABELS: Record<string, Bilingual> = {
  Housed: { en: "has stable housing", es: "tiene vivienda estable" },
  AtRisk: { en: "at risk of losing housing", es: "en riesgo de perder su vivienda" },
  Homeless: { en: "without a place to stay", es: "sin un lugar donde quedarse" },
  Transitional: { en: "in transitional housing", es: "en vivienda de transición" },
  Shelter: { en: "staying in a shelter", es: "en un albergue" },
};

const housingLabel = (status: string): Bilingual => HOUSING_LABELS[status] ?? { en: status, es: status };

/** Whole years of age on `asOf`, both in UTC. */
export function ageOn(dateOfBirth: number, asOf: number): number {
  const dob = new Date(dateOfBirth);
  const now = new Date(asOf);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < dob.getUTCMonth() ||
    (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function normalizeZip(zip: string | null | undefined): string | null {
  if (!zip) return null;
  const m = zip.trim().match(/^(\d{5})(?:-\d{4})?$/);
  return m ? m[1] : null;
}

export function normalizeCounty(county: string | null | undefined): string | null {
  if (!county) return null;
  const c = county
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^condado de /, "")
    .replace(/ (county|parish|borough)$/, "")
    .trim();
  return c || null;
}

function hasRules(rules: EligibilityRules | null | undefined): rules is EligibilityRules {
  if (!rules) return false;
  return (
    typeof rules.incomeLimitPercentFpl === "number" ||
    typeof rules.minAge === "number" ||
    typeof rules.maxAge === "number" ||
    (rules.zipCodes?.length ?? 0) > 0 ||
    (rules.counties?.length ?? 0) > 0 ||
    !!rules.requireDependents ||
    !!rules.requireVeteran ||
    !!rules.requireDisability ||
    (rules.housingStatuses?.length ?? 0) > 0
  );
}

function incomeCheck(percent: number, facts: ApplicantFacts): RuleCheck {
  const label = {
    en: `Income up to ${percent}% of the poverty level`,
    es: `Ingresos de hasta el ${percent}% del nivel de pobreza`,
  };
  const size = facts.householdSize;
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1) {
    return {
      rule: "income",
      result: "unknown",
      label,
      reason: {
        en: "We need to know how many people live in your home.",
        es: "Necesitamos saber cuántas personas viven en su hogar.",
      },
    };
  }
  const limit = incomeLimitFor(size, percent);
  if (limit === null) {
    return { rule: "income", result: "unknown", label, reason: { en: "Staff will check your income.", es: "El personal revisará sus ingresos." } };
  }
  const people = { en: size === 1 ? "1 person" : `${size} people`, es: size === 1 ? "1 persona" : `${size} personas` };
  const income = facts.annualIncome;
  if (typeof income !== "number" || !Number.isFinite(income) || income < 0) {
    return {
      rule: "income",
      result: "unknown",
      label,
      reason: {
        en: `A home with ${people.en} can earn up to ${money(limit)} a year. We need to know your income.`,
        es: `Un hogar de ${people.es} puede ganar hasta ${money(limit)} al año. Necesitamos saber sus ingresos.`,
      },
    };
  }
  if (income <= limit) {
    return {
      rule: "income",
      result: "pass",
      label,
      reason: {
        en: `A home with ${people.en} can earn up to ${money(limit)} a year. Your income of ${money(income)} is within the limit.`,
        es: `Un hogar de ${people.es} puede ganar hasta ${money(limit)} al año. Sus ingresos de ${money(income)} están dentro del límite.`,
      },
    };
  }
  return {
    rule: "income",
    result: "fail",
    label,
    reason: {
      en: `A home with ${people.en} can earn up to ${money(limit)} a year. Your income of ${money(income)} is over the limit.`,
      es: `Un hogar de ${people.es} puede ganar hasta ${money(limit)} al año. Sus ingresos de ${money(income)} pasan el límite.`,
    },
  };
}

function ageCheck(minAge: number | undefined, maxAge: number | undefined, facts: ApplicantFacts, asOf: number): RuleCheck {
  const range =
    minAge !== undefined && maxAge !== undefined
      ? { en: `Age ${minAge} to ${maxAge}`, es: `Edad de ${minAge} a ${maxAge} años` }
      : minAge !== undefined
        ? { en: `Age ${minAge} or older`, es: `Edad de ${minAge} años o más` }
        : { en: `Age ${maxAge} or younger`, es: `Edad de ${maxAge} años o menos` };
  if (typeof facts.dateOfBirth !== "number" || !Number.isFinite(facts.dateOfBirth)) {
    return { rule: "age", result: "unknown", label: range, reason: { en: "We need your date of birth.", es: "Necesitamos su fecha de nacimiento." } };
  }
  const age = ageOn(facts.dateOfBirth, asOf);
  const ok = (minAge === undefined || age >= minAge) && (maxAge === undefined || age <= maxAge);
  return {
    rule: "age",
    result: ok ? "pass" : "fail",
    label: range,
    reason: ok
      ? { en: `You are ${age}. That fits this program.`, es: `Usted tiene ${age} años. Eso cumple con este programa.` }
      : { en: `You are ${age}. This program is for: ${range.en.toLowerCase()}.`, es: `Usted tiene ${age} años. Este programa es para: ${range.es.toLowerCase()}.` },
  };
}

function areaCheck(rules: EligibilityRules, facts: ApplicantFacts): RuleCheck {
  const label = { en: "Lives in the service area", es: "Vive en el área de servicio" };
  const zips = (rules.zipCodes ?? []).map(normalizeZip).filter((z): z is string => !!z);
  const counties = (rules.counties ?? []).map(normalizeCounty).filter((c): c is string => !!c);
  const zip = normalizeZip(facts.zipCode);
  const county = normalizeCounty(facts.county);

  const zipMatch = zips.length === 0 ? null : zip === null ? null : zips.includes(zip);
  const countyMatch = counties.length === 0 ? null : county === null ? null : counties.includes(county);

  if (zipMatch === true || countyMatch === true) {
    return { rule: "serviceArea", result: "pass", label, reason: { en: "You live in an area this program serves.", es: "Usted vive en un área que atiende este programa." } };
  }
  // A mismatch is only final once every list staff set has an answer: a ZIP
  // outside the list could still be inside a listed county.
  const unanswered = (zips.length > 0 && zipMatch === null) || (counties.length > 0 && countyMatch === null);
  if (unanswered) {
    return {
      rule: "serviceArea",
      result: "unknown",
      label,
      reason: { en: "We need your ZIP code or county to check where you live.", es: "Necesitamos su código postal o condado para revisar dónde vive." },
    };
  }
  return {
    rule: "serviceArea",
    result: "fail",
    label,
    reason: { en: "This program does not serve the area where you live.", es: "Este programa no atiende el área donde usted vive." },
  };
}

function yesNoCheck(rule: RuleKey, value: boolean | null | undefined, text: { label: Bilingual; yes: Bilingual; no: Bilingual; ask: Bilingual }): RuleCheck {
  if (value === true) return { rule, result: "pass", label: text.label, reason: text.yes };
  if (value === false) return { rule, result: "fail", label: text.label, reason: text.no };
  return { rule, result: "unknown", label: text.label, reason: text.ask };
}

/**
 * Check an applicant against a program's rules.
 *  - any rule failed           -> "not_eligible"
 *  - any rule we can't check   -> "likely_eligible" (staff confirm)
 *  - every rule passed         -> "eligible"
 *  - no rules set              -> "likely_eligible" (staff decide)
 */
export function evaluateEligibility(
  rules: EligibilityRules | null | undefined,
  facts: ApplicantFacts,
  asOf: number
): EligibilityOutcome {
  if (!hasRules(rules)) {
    return {
      status: "likely_eligible",
      checks: [],
      summary: {
        en: "This program has no automatic rules. Staff will review your application.",
        es: "Este programa no tiene reglas automáticas. El personal revisará su solicitud.",
      },
    };
  }

  const checks: RuleCheck[] = [];
  if (typeof rules.incomeLimitPercentFpl === "number") checks.push(incomeCheck(rules.incomeLimitPercentFpl, facts));
  if (typeof rules.minAge === "number" || typeof rules.maxAge === "number") checks.push(ageCheck(rules.minAge, rules.maxAge, facts, asOf));
  if ((rules.zipCodes?.length ?? 0) > 0 || (rules.counties?.length ?? 0) > 0) checks.push(areaCheck(rules, facts));
  if (rules.requireDependents) {
    checks.push(
      yesNoCheck("dependents", facts.hasDependents, {
        label: { en: "Has children or dependents at home", es: "Tiene hijos o dependientes en casa" },
        yes: { en: "You have children or dependents at home.", es: "Usted tiene hijos o dependientes en casa." },
        no: { en: "This program is for homes with children or dependents.", es: "Este programa es para hogares con hijos o dependientes." },
        ask: { en: "We need to know if you have children or dependents.", es: "Necesitamos saber si tiene hijos o dependientes." },
      })
    );
  }
  if (rules.requireVeteran) {
    checks.push(
      yesNoCheck("veteran", facts.isVeteran, {
        label: { en: "Served in the U.S. military", es: "Sirvió en las fuerzas armadas de EE. UU." },
        yes: { en: "You served in the military.", es: "Usted sirvió en las fuerzas armadas." },
        no: { en: "This program is for veterans.", es: "Este programa es para veteranos." },
        ask: { en: "We need to know if you are a veteran.", es: "Necesitamos saber si es veterano." },
      })
    );
  }
  if (rules.requireDisability) {
    checks.push(
      yesNoCheck("disability", facts.hasDisability, {
        label: { en: "Has a disability", es: "Tiene una discapacidad" },
        yes: { en: "You told us you have a disability.", es: "Usted nos dijo que tiene una discapacidad." },
        no: { en: "This program is for people with a disability.", es: "Este programa es para personas con una discapacidad." },
        ask: { en: "We need to know if you have a disability.", es: "Necesitamos saber si tiene una discapacidad." },
      })
    );
  }
  if ((rules.housingStatuses?.length ?? 0) > 0) {
    const allowed = rules.housingStatuses!;
    const label = {
      en: `Housing: ${allowed.map((s) => housingLabel(s).en).join(" or ")}`,
      es: `Vivienda: ${allowed.map((s) => housingLabel(s).es).join(" o ")}`,
    };
    if (!facts.housingStatus) {
      checks.push({ rule: "housing", result: "unknown", label, reason: { en: "We need to know where you live now.", es: "Necesitamos saber dónde vive ahora." } });
    } else if (allowed.includes(facts.housingStatus)) {
      checks.push({ rule: "housing", result: "pass", label, reason: { en: "Your housing situation fits this program.", es: "Su situación de vivienda cumple con este programa." } });
    } else {
      checks.push({ rule: "housing", result: "fail", label, reason: { en: "This program serves people in a different housing situation.", es: "Este programa atiende a personas en otra situación de vivienda." } });
    }
  }

  const failed = checks.filter((c) => c.result === "fail").length;
  const unknown = checks.filter((c) => c.result === "unknown").length;
  if (failed > 0) {
    return {
      status: "not_eligible",
      checks,
      summary: {
        en: "You may not qualify for this program. Staff will still look at your application.",
        es: "Es posible que no califique para este programa. El personal revisará su solicitud de todos modos.",
      },
    };
  }
  if (unknown > 0) {
    return {
      status: "likely_eligible",
      checks,
      summary: {
        en: "You may qualify. Staff need to check a few things.",
        es: "Es posible que califique. El personal necesita revisar algunas cosas.",
      },
    };
  }
  return {
    status: "eligible",
    checks,
    summary: { en: "You look eligible for this program.", es: "Parece que usted califica para este programa." },
  };
}

export const FPL_NOTE: Bilingual = {
  en: `Uses the ${FPL_TABLE.year} federal poverty guidelines for the 48 contiguous states and DC.`,
  es: `Usa las pautas federales de pobreza de ${FPL_TABLE.year} para los 48 estados contiguos y DC.`,
};
