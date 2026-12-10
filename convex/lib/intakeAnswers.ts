// The shape of a public application, shared by the schema, the public
// functions and the browser form. Only depends on convex/values, so the form
// can import the option lists from here too.

import { v } from "convex/values";

export const GENDERS = ["Female", "Male", "NonBinary", "Other", "PreferNotToSay"] as const;
export const HOUSING_STATUSES = ["Housed", "AtRisk", "Homeless", "Transitional", "Shelter"] as const;
export const URGENCY_LEVELS = ["Low", "Medium", "High", "Critical"] as const;
export const NEEDS = [
  "housing",
  "food",
  "health",
  "mentalHealth",
  "substanceUse",
  "employment",
  "education",
  "legal",
  "childcare",
  "seniors",
  "other",
] as const;
export const REFERRAL_SOURCES = ["SelfReferral", "CommunityOrg", "GovernmentAgency", "Healthcare", "School", "Other"] as const;
export const LANGUAGES = ["English", "Spanish", "Other"] as const;
export const INCOME_PERIODS = ["month", "year"] as const;
export const DOCUMENT_TYPES = ["id", "income", "address", "other"] as const;

export type Gender = (typeof GENDERS)[number];
export type HousingStatus = (typeof HOUSING_STATUSES)[number];
export type UrgencyLevel = (typeof URGENCY_LEVELS)[number];
export type Need = (typeof NEEDS)[number];

/** Every field is optional: a draft fills in step by step. */
export const draftAnswersFields = {
  // About you
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  dateOfBirth: v.optional(v.string()), // YYYY-MM-DD
  gender: v.optional(v.string()),
  ethnicity: v.optional(v.string()),
  primaryLanguage: v.optional(v.string()),
  phone: v.optional(v.string()),
  email: v.optional(v.string()),
  address: v.optional(v.string()),
  city: v.optional(v.string()),
  state: v.optional(v.string()),
  zipCode: v.optional(v.string()),
  county: v.optional(v.string()),
  // Household
  householdSize: v.optional(v.number()),
  hasDependents: v.optional(v.boolean()),
  isVeteran: v.optional(v.boolean()),
  hasDisability: v.optional(v.boolean()),
  // Income
  noIncome: v.optional(v.boolean()),
  incomeAmount: v.optional(v.number()),
  incomePeriod: v.optional(v.string()),
  // Housing
  housingStatus: v.optional(v.string()),
  // Needs
  needs: v.optional(v.array(v.string())),
  statement: v.optional(v.string()),
  urgency: v.optional(v.string()),
  referralSource: v.optional(v.string()),
  programIds: v.optional(v.array(v.string())),
  // Consent step
  emailUpdates: v.optional(v.boolean()),
};

export const draftAnswersValidator = v.object(draftAnswersFields);

export type DraftAnswers = {
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  gender?: string;
  ethnicity?: string;
  primaryLanguage?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  county?: string;
  householdSize?: number;
  hasDependents?: boolean;
  isVeteran?: boolean;
  hasDisability?: boolean;
  noIncome?: boolean;
  incomeAmount?: number;
  incomePeriod?: string;
  housingStatus?: string;
  needs?: string[];
  statement?: string;
  urgency?: string;
  referralSource?: string;
  programIds?: string[];
  emailUpdates?: boolean;
};

/** Longest value we keep for each text field. */
export const TEXT_LIMITS: Record<string, number> = {
  firstName: 60,
  lastName: 60,
  dateOfBirth: 10,
  gender: 20,
  ethnicity: 60,
  primaryLanguage: 40,
  phone: 30,
  email: 254,
  address: 160,
  city: 80,
  state: 40,
  zipCode: 10,
  county: 60,
  incomePeriod: 10,
  housingStatus: 20,
  statement: 2000,
  urgency: 20,
  referralSource: 30,
};

export const MAX_PROGRAMS_PER_APPLICATION = 5;
export const MAX_HOUSEHOLD_SIZE = 20;
export const MAX_ANNUAL_INCOME = 10_000_000;

/** Parse "YYYY-MM-DD" to UTC midnight in ms, or null if it isn't a real date. */
export function parseIsoDate(value: string | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  return ms;
}

/** Yearly household income from the answers, 0 for "no income", null if not given. */
export function annualIncomeFrom(answers: DraftAnswers): number | null {
  if (answers.noIncome) return 0;
  if (typeof answers.incomeAmount !== "number" || !Number.isFinite(answers.incomeAmount)) return null;
  if (answers.incomeAmount < 0) return null;
  const yearly = answers.incomePeriod === "month" ? answers.incomeAmount * 12 : answers.incomeAmount;
  return Math.round(yearly * 100) / 100;
}
