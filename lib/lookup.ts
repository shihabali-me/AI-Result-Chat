import type { Row, SubjectCode } from "./types.js"

const MAX_CANDIDATES = 5

/** Lowercase, drop punctuation, collapse whitespace — shared by the parser and queries. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export type LookupResult =
  | { kind: "match"; row: Row }
  | { kind: "candidates"; candidates: Row[] }
  | { kind: "none" }

/** Iterative Levenshtein edit distance. */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  let curr = new Array<number>(b.length + 1)
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    ;[prev, curr] = [curr, prev]
  }
  return prev[b.length]
}

/**
 * Fuzzy distance between a query and a name. Token-aware so multi-word typos
 * align word-by-word (e.g. "shihb ali" → "shihab ali") instead of being thrown
 * off by extra name parts like an "md" prefix. Lower is better.
 */
function nameDistance(query: string, row: Row): number {
  const qTokens = query.split(" ").filter(Boolean)
  const nTokens = row.nameNormalized.split(" ").filter(Boolean)
  if (!qTokens.length || !nTokens.length) return Infinity

  // Sum, per query token, the closest name token — edits to align the query.
  let aligned = 0
  for (const qt of qTokens) {
    let best = Infinity
    for (const nt of nTokens) best = Math.min(best, levenshtein(qt, nt))
    aligned += best
  }

  // Also allow a plain whole-string match (helps single-token queries).
  return Math.min(aligned, levenshtein(query, row.nameNormalized))
}

/**
 * Find a student by registration number or name.
 * Order: exact registration → exact name → substring → fuzzy (Levenshtein).
 * Returns a single match, a short candidate list ("did you mean…"), or none.
 */
export function findByNameOrReg(rows: Row[], query: string): LookupResult {
  const q = query.trim()
  if (!q) return { kind: "none" }

  // 1. Exact registration (ignoring internal spaces).
  const qReg = q.replace(/\s+/g, "")
  const byReg = rows.find((r) => r.registration.replace(/\s+/g, "") === qReg)
  if (byReg) return { kind: "match", row: byReg }

  const nq = normalizeName(q)
  if (!nq) return { kind: "none" }

  // 2. Exact normalized name.
  const exact = rows.filter((r) => r.nameNormalized === nq)
  if (exact.length === 1) return { kind: "match", row: exact[0] }
  if (exact.length > 1) return { kind: "candidates", candidates: exact.slice(0, MAX_CANDIDATES) }

  // 3. Substring.
  const subs = rows.filter((r) => r.nameNormalized.includes(nq))
  if (subs.length === 1) return { kind: "match", row: subs[0] }
  if (subs.length > 1) return { kind: "candidates", candidates: subs.slice(0, MAX_CANDIDATES) }

  // 4. Fuzzy.
  const scored = rows
    .map((row) => ({ row, score: nameDistance(nq, row) }))
    .sort((a, b) => a.score - b.score)

  const queryChars = nq.replace(/\s+/g, "").length
  const threshold = Math.max(1, Math.floor(queryChars * 0.34))
  const within = scored.filter((s) => s.score <= threshold)
  if (within.length === 0) return { kind: "none" }
  if (within.length === 1) return { kind: "match", row: within[0].row }
  // A clearly closest candidate wins; otherwise offer the list.
  if (within[0].score < within[1].score) return { kind: "match", row: within[0].row }
  return { kind: "candidates", candidates: within.slice(0, MAX_CANDIDATES).map((s) => s.row) }
}

export interface SubjectTopper {
  row: Row
  mark: number
}

/** Highest scorers in one subject (numeric marks only), descending. */
export function topInSubject(rows: Row[], code: SubjectCode, limit = 1): SubjectTopper[] {
  return rows
    .map((row) => ({ row, mark: row.marks[code] }))
    .filter((x): x is SubjectTopper => typeof x.mark === "number")
    .sort((a, b) => b.mark - a.mark)
    .slice(0, Math.max(1, limit))
}

export interface ClassStats {
  totalStudents: number
  passed: number
  failed: number
  notAppeared: number
  /** Division-wise breakdown. firstDivision + secondDivision + thirdDivision === passed. */
  breakdown: {
    firstDivision: number
    secondDivision: number
    thirdDivision: number
    fail: number
    notAppeared: number
  }
  highestTotal: number | null
  topper: { name: string; serial: string; total: number } | null
  averageTotal: number | null
}

type ResultCategory = "first" | "second" | "third" | "otherPass" | "fail" | "notAppeared"

function categorize(row: Row): ResultCategory {
  const result = row.result.toLowerCase().trim()
  // Empty, absent, or a withheld status code (WE/RR/AA) → not appeared.
  if (!result || /absent|withheld|not\s*appear|^(we|rr|aa)$/.test(result)) {
    return "notAppeared"
  }
  if (/fail/.test(result)) return "fail"
  if (/first/.test(result)) return "first"
  if (/second/.test(result)) return "second"
  if (/third/.test(result)) return "third"
  return "otherPass" // a pass without a recognized division label
}

/** Aggregate pass/fail/not-appeared counts, a division breakdown, and highest/average total. */
export function classStats(rows: Row[]): ClassStats {
  const counts: Record<ResultCategory, number> = {
    first: 0,
    second: 0,
    third: 0,
    otherPass: 0,
    fail: 0,
    notAppeared: 0,
  }
  let highestTotal: number | null = null
  let topper: ClassStats["topper"] = null
  let sum = 0
  let count = 0

  for (const row of rows) {
    counts[categorize(row)]++

    if (typeof row.total === "number") {
      sum += row.total
      count++
      if (highestTotal === null || row.total > highestTotal) {
        highestTotal = row.total
        topper = { name: row.name, serial: row.serial, total: row.total }
      }
    }
  }

  return {
    totalStudents: rows.length,
    passed: counts.first + counts.second + counts.third + counts.otherPass,
    failed: counts.fail,
    notAppeared: counts.notAppeared,
    breakdown: {
      firstDivision: counts.first,
      secondDivision: counts.second,
      thirdDivision: counts.third,
      fail: counts.fail,
      notAppeared: counts.notAppeared,
    },
    highestTotal,
    topper,
    averageTotal: count ? Math.round((sum / count) * 100) / 100 : null,
  }
}
