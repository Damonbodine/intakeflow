/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ai from "../ai.js";
import type * as aiHelpers from "../aiHelpers.js";
import type * as applications from "../applications.js";
import type * as auditLogs from "../auditLogs.js";
import type * as clients from "../clients.js";
import type * as consent from "../consent.js";
import type * as crons from "../crons.js";
import type * as dashboard from "../dashboard.js";
import type * as documents from "../documents.js";
import type * as eligibility from "../eligibility.js";
import type * as emails from "../emails.js";
import type * as enrollments from "../enrollments.js";
import type * as funderReports from "../funderReports.js";
import type * as intakeForms from "../intakeForms.js";
import type * as lib_applicantEmails from "../lib/applicantEmails.js";
import type * as lib_consent from "../lib/consent.js";
import type * as lib_csv from "../lib/csv.js";
import type * as lib_documents from "../lib/documents.js";
import type * as lib_eligibility from "../lib/eligibility.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_facts from "../lib/facts.js";
import type * as lib_fpl from "../lib/fpl.js";
import type * as lib_intake from "../lib/intake.js";
import type * as lib_intakeAnswers from "../lib/intakeAnswers.js";
import type * as notifications from "../notifications.js";
import type * as programSlots from "../programSlots.js";
import type * as programs from "../programs.js";
import type * as publicIntake from "../publicIntake.js";
import type * as seed from "../seed.js";
import type * as staffAssignments from "../staffAssignments.js";
import type * as users from "../users.js";
import type * as waitlistEntries from "../waitlistEntries.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ai: typeof ai;
  aiHelpers: typeof aiHelpers;
  applications: typeof applications;
  auditLogs: typeof auditLogs;
  clients: typeof clients;
  consent: typeof consent;
  crons: typeof crons;
  dashboard: typeof dashboard;
  documents: typeof documents;
  eligibility: typeof eligibility;
  emails: typeof emails;
  enrollments: typeof enrollments;
  funderReports: typeof funderReports;
  intakeForms: typeof intakeForms;
  "lib/applicantEmails": typeof lib_applicantEmails;
  "lib/consent": typeof lib_consent;
  "lib/csv": typeof lib_csv;
  "lib/documents": typeof lib_documents;
  "lib/eligibility": typeof lib_eligibility;
  "lib/email": typeof lib_email;
  "lib/facts": typeof lib_facts;
  "lib/fpl": typeof lib_fpl;
  "lib/intake": typeof lib_intake;
  "lib/intakeAnswers": typeof lib_intakeAnswers;
  notifications: typeof notifications;
  programSlots: typeof programSlots;
  programs: typeof programs;
  publicIntake: typeof publicIntake;
  seed: typeof seed;
  staffAssignments: typeof staffAssignments;
  users: typeof users;
  waitlistEntries: typeof waitlistEntries;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
