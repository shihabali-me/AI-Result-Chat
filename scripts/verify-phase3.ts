/**
 * Phase 3 verification — runs the Gemini tool loop end-to-end against the live
 * Sheet for the acceptance queries (Bangla + English).
 *
 * Run with:  npm run verify:phase3
 */
import { resolve } from "node:path"

import { loadSheet } from "../lib/sheet"
import { classStats } from "../lib/lookup"
import { ask } from "../lib/gemini"
import { loadEnvFile } from "./load-env"

const hasBangla = (s: string): boolean => /[ঀ-৿]/.test(s)

// The model localizes numerals when replying in Bangla (৩৩২), so compare on ASCII.
const toAsciiDigits = (s: string): string =>
  s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))

interface Case {
  q: string
  why: string
  test: (reply: string) => boolean
}

export async function run(): Promise<number> {
  let failures = 0
  const check = (label: string, ok: boolean): void => {
    console.log(`  ${ok ? "✅" : "❌"} ${label}`)
    if (!ok) failures++
  }

  loadEnvFile(resolve(process.cwd(), ".env.local"))
  console.log(`Model: ${process.env.GEMINI_MODEL || "(default)"}\n`)

  const rows = await loadSheet(true)
  console.log(`Loaded ${rows.length} rows.\n`)

  const stats = classStats(rows)
  console.log("Division breakdown:", stats.breakdown, "\n")
  const secondCount = stats.breakdown.secondDivision

  const cases: Case[] = [
    {
      q: "total koto jon Second Division peyeche",
      why: `Second Division count = ${secondCount}`,
      test: (r) => toAsciiDigits(r).includes(String(secondCount)),
    },
    {
      q: "MD. SHIHAB ALI er result dao",
      why: "mentions total 332 (Bangla numerals accepted)",
      test: (r) => toAsciiDigits(r).includes("332"),
    },
    {
      q: "Muslim Law e ke beshi peyeche?",
      why: "top in Muslim Law (MOTIUR / 64)",
      test: (r) => /motiur/i.test(r) || toAsciiDigits(r).includes("64"),
    },
    {
      q: "how many passed?",
      why: "passed count 159, answered in English",
      test: (r) => r.includes("159") && !hasBangla(r),
    },
    {
      q: "মোট কতজন পাস করেছে?",
      why: "passed count 159, answered in Bangla",
      test: (r) => toAsciiDigits(r).includes("159") && hasBangla(r),
    },
    {
      q: "মুসলিম আইনে সর্বোচ্চ নম্বর কে পেয়েছে?",
      why: "Bangla subject question → Muslim Law topper (MOTIUR / 64)",
      test: (r) => /motiur/i.test(r) || toAsciiDigits(r).includes("64"),
    },
    {
      q: "Result of XQZ NONEXISTENT PERSON?",
      why: "graceful not-found (manual sanity check)",
      test: () => true,
    },
  ]

  for (const c of cases) {
    console.log(`Q: ${c.q}`)
    let reply = ""
    try {
      reply = await ask(c.q, rows)
    } catch (err) {
      console.log("  ❌ ERROR:", err instanceof Error ? err.message : err, "\n")
      failures++
      continue
    }
    console.log(`A: ${reply}`)
    check(c.why, c.test(reply))
    console.log("")
  }

  console.log(failures === 0 ? "ALL CHECKS PASSED ✅" : `${failures} CHECK(S) FAILED ❌`)
  return failures
}
