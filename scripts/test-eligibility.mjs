// Checks the pure eligibility function. Run from the repo root:
//   node scripts/test-eligibility.mjs
// It bundles convex/lib/eligibility.ts with esbuild (already installed as a
// dependency of convex) and runs plain assertions. No database needed.

import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "eligibility-"));
const outfile = join(dir, "eligibility.mjs");
await build({
  stdin: {
    contents: 'export * from "./convex/lib/eligibility.ts"; export * from "./convex/lib/fpl.ts";',
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  outfile,
  logLevel: "silent",
});
const { evaluateEligibility, ageOn, fplForHouseholdSize, incomeLimitFor, FPL_TABLE } = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true, force: true });

const AS_OF = Date.UTC(2026, 5, 15); // 15 June 2026
const dob = (iso) => Date.parse(`${iso}T00:00:00Z`);
let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (err) {
    console.error(`  FAIL ${name}`);
    throw err;
  }
}

console.log("FPL table");
test("2025 values: 1 person $15,650, +$5,500 each", () => {
  assert.equal(FPL_TABLE.year, 2025);
  assert.equal(fplForHouseholdSize(1), 15650);
  assert.equal(fplForHouseholdSize(2), 21150);
  assert.equal(fplForHouseholdSize(4), 32150);
  assert.equal(fplForHouseholdSize(8), 54150);
  assert.equal(fplForHouseholdSize(0), null);
  assert.equal(fplForHouseholdSize(2.5), null);
});
test("percent limits are exact (138% of 1 person = $21,597)", () => {
  assert.equal(incomeLimitFor(1, 138), 21597);
  assert.equal(incomeLimitFor(3, 200), 53300);
  assert.equal(incomeLimitFor(1, 100), 15650);
});

console.log("Income rule and household size boundaries");
const income200 = { incomeLimitPercentFpl: 200 };
test("household of 3 exactly at the 200% limit passes", () => {
  const r = evaluateEligibility(income200, { householdSize: 3, annualIncome: 53300 }, AS_OF);
  assert.equal(r.status, "eligible");
  assert.equal(r.checks[0].result, "pass");
});
test("household of 3 one dollar over the limit fails", () => {
  const r = evaluateEligibility(income200, { householdSize: 3, annualIncome: 53301 }, AS_OF);
  assert.equal(r.status, "not_eligible");
  assert.equal(r.checks[0].result, "fail");
});
test("the same income passes once the household grows to 4", () => {
  // 200% for 4 people is $64,300.
  const r = evaluateEligibility(income200, { householdSize: 4, annualIncome: 53301 }, AS_OF);
  assert.equal(r.status, "eligible");
});
test("household of 1 at 100% FPL: $15,650 passes, $15,651 fails", () => {
  const rules = { incomeLimitPercentFpl: 100 };
  assert.equal(evaluateEligibility(rules, { householdSize: 1, annualIncome: 15650 }, AS_OF).status, "eligible");
  assert.equal(evaluateEligibility(rules, { householdSize: 1, annualIncome: 15651 }, AS_OF).status, "not_eligible");
});
test("no income counts as $0 and passes", () => {
  assert.equal(evaluateEligibility(income200, { householdSize: 1, annualIncome: 0 }, AS_OF).status, "eligible");
});
test("missing income or household size is unknown, so likely eligible", () => {
  assert.equal(evaluateEligibility(income200, { householdSize: 2 }, AS_OF).status, "likely_eligible");
  assert.equal(evaluateEligibility(income200, { annualIncome: 1000 }, AS_OF).status, "likely_eligible");
});
test("reasons come in English and Spanish", () => {
  const r = evaluateEligibility(income200, { householdSize: 3, annualIncome: 60000 }, AS_OF);
  assert.match(r.checks[0].reason.en, /\$53,300/);
  assert.match(r.checks[0].reason.es, /\$53,300/);
  assert.match(r.summary.es, /califique/);
});

console.log("Age, area and household facts");
test("age is counted by birthday, not by year", () => {
  assert.equal(ageOn(dob("2008-06-15"), AS_OF), 18);
  assert.equal(ageOn(dob("2008-06-16"), AS_OF), 17);
});
test("age 18 to 24: 18th birthday today passes, day before fails", () => {
  const rules = { minAge: 18, maxAge: 24 };
  assert.equal(evaluateEligibility(rules, { dateOfBirth: dob("2008-06-15") }, AS_OF).status, "eligible");
  assert.equal(evaluateEligibility(rules, { dateOfBirth: dob("2008-06-16") }, AS_OF).status, "not_eligible");
});
test("ZIP list: ZIP+4 matches, other ZIP fails, missing ZIP is unknown", () => {
  const rules = { zipCodes: ["78701", "78702"] };
  assert.equal(evaluateEligibility(rules, { zipCode: "78702-1234" }, AS_OF).status, "eligible");
  assert.equal(evaluateEligibility(rules, { zipCode: "10001" }, AS_OF).status, "not_eligible");
  assert.equal(evaluateEligibility(rules, {}, AS_OF).status, "likely_eligible");
});
test("ZIP or county: a listed county passes even with another ZIP", () => {
  const rules = { zipCodes: ["78701"], counties: ["Travis County"] };
  assert.equal(evaluateEligibility(rules, { zipCode: "78660", county: "travis" }, AS_OF).status, "eligible");
  assert.equal(evaluateEligibility(rules, { zipCode: "78660" }, AS_OF).status, "likely_eligible");
  assert.equal(evaluateEligibility(rules, { zipCode: "78660", county: "Hays" }, AS_OF).status, "not_eligible");
});
test("required household facts: veteran and dependents", () => {
  const rules = { requireVeteran: true, requireDependents: true };
  assert.equal(evaluateEligibility(rules, { isVeteran: true, hasDependents: true }, AS_OF).status, "eligible");
  assert.equal(evaluateEligibility(rules, { isVeteran: true, hasDependents: false }, AS_OF).status, "not_eligible");
  assert.equal(evaluateEligibility(rules, { isVeteran: true }, AS_OF).status, "likely_eligible");
});
test("housing statuses", () => {
  const rules = { housingStatuses: ["Homeless", "Shelter"] };
  assert.equal(evaluateEligibility(rules, { housingStatus: "Shelter" }, AS_OF).status, "eligible");
  assert.equal(evaluateEligibility(rules, { housingStatus: "Housed" }, AS_OF).status, "not_eligible");
});
test("a fail beats an unknown", () => {
  const rules = { incomeLimitPercentFpl: 150, requireVeteran: true };
  assert.equal(evaluateEligibility(rules, { householdSize: 1, annualIncome: 90000 }, AS_OF).status, "not_eligible");
});
test("no rules at all: likely eligible, no checks", () => {
  const r = evaluateEligibility(undefined, { householdSize: 1 }, AS_OF);
  assert.equal(r.status, "likely_eligible");
  assert.equal(r.checks.length, 0);
  assert.equal(evaluateEligibility({ zipCodes: [] }, {}, AS_OF).checks.length, 0);
});

console.log(`\n${passed} checks passed.`);
