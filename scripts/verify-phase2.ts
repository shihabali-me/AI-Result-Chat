/**
 * Phase 2 verification — proves the Sheet load + lookups work against the live sheet.
 *
 * Run with:  npm run verify:phase2
 * (loaded + transpiled by scripts/run-verify.mjs via Vite's SSR loader).
 *
 * Acceptance: MD. SHIHAB ALI → serial 135, total 332, Second Division.
 */
import { resolve } from "node:path"

import { loadSheet } from "../lib/sheet"
import { findByNameOrReg, topInSubject, classStats } from "../lib/lookup"
import { resolveSubjectCode, subjectTitle } from "../lib/subjects"
import { loadEnvFile } from "./load-env"

/** Returns the number of failed checks (0 = all passed). */
export async function run(): Promise<number> {
  let failures = 0
  const check = (label: string, actual: unknown, expected: unknown): void => {
    const ok = String(actual) === String(expected)
    console.log(
      `  ${ok ? "✅" : "❌"} ${label}: ${JSON.stringify(actual)}` +
        (ok ? "" : ` (expected ${JSON.stringify(expected)})`),
    )
    if (!ok) failures++
  }

  loadEnvFile(resolve(process.cwd(), ".env.local"))

  console.log("Loading sheet…")
  const rows = await loadSheet(true)
  console.log(`Loaded ${rows.length} rows.\n`)

  // Calibration aid: what Result strings and non-numeric mark tokens exist?
  const resultValues = new Set<string>()
  const tokens = new Set<string>()
  for (const r of rows) {
    resultValues.add(r.result || "(empty)")
    for (const m of Object.values(r.marks)) if (typeof m === "string") tokens.add(m)
    if (typeof r.total === "string") tokens.add(`total=${r.total}`)
  }
  console.log("Distinct Result values:", [...resultValues].sort())
  console.log("Distinct non-numeric tokens:", [...tokens].sort(), "\n")

  // --- Acceptance check: MD. SHIHAB ALI ---
  console.log("findByNameOrReg('MD. SHIHAB ALI'):")
  const res = findByNameOrReg(rows, "MD. SHIHAB ALI")
  if (res.kind !== "match") {
    console.log(
      "  ❌ expected a single match, got:",
      res.kind,
      res.kind === "candidates" ? res.candidates.map((c) => c.name) : "",
    )
    failures++
  } else {
    console.log(`  matched: ${res.row.name}`)
    check("serial", res.row.serial, 135)
    check("total", res.row.total, 332)
    check("result", res.row.result, "Second Division")
    console.log("  marks:", res.row.marks)
  }

  // --- Fuzzy / typo demo ---
  console.log("\nFuzzy lookups:")
  for (const q of ["shihab", "shihb ali", "19999999"]) {
    const r = findByNameOrReg(rows, q)
    const detail =
      r.kind === "match"
        ? r.row.name
        : r.kind === "candidates"
          ? r.candidates.map((c) => c.name)
          : "(none)"
    console.log(`  '${q}' -> ${r.kind}:`, detail)
  }

  // --- topInSubject (Muslim Law) ---
  const code = resolveSubjectCode("Muslim Law")
  if (code) {
    console.log(`\ntopInSubject(${code} = ${subjectTitle(code)}), top 3:`)
    for (const t of topInSubject(rows, code, 3)) {
      console.log(`  ${t.mark}  ${t.row.name} (serial ${t.row.serial})`)
    }
  }

  // --- classStats ---
  console.log("\nclassStats:")
  console.log(" ", classStats(rows))

  console.log(
    `\n${failures === 0 ? "ALL CHECKS PASSED ✅" : `${failures} CHECK(S) FAILED ❌`}`,
  )
  return failures
}
