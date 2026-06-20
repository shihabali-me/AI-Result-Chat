import { SUBJECT_CODES, type SubjectCode } from "./types.js"

/** Subject code → human title (single source of truth, per the spec). */
export const SUBJECTS: Record<SubjectCode, string> = {
  "000501": "Jurisprudence",
  "000502": "Law of Contract & Tort",
  "000503": "Muslim Law",
  "000504": "Equity, Trust, Specific Relief & Hindu Law",
  "000505": "Constitutional Law of Bangladesh, UK and USA",
  "000506": "Labour Laws of Bangladesh",
  "000507": "Law of Taxation",
}

export function subjectTitle(code: SubjectCode): string {
  return SUBJECTS[code]
}

/** A few extra keywords that map free text onto a subject code. */
const KEYWORDS: Record<string, SubjectCode> = {
  jurisprudence: "000501",
  contract: "000502",
  tort: "000502",
  muslim: "000503",
  equity: "000504",
  trust: "000504",
  hindu: "000504",
  constitutional: "000505",
  constitution: "000505",
  labour: "000506",
  labor: "000506",
  taxation: "000507",
  tax: "000507",
}

/** Resolve a free-text subject reference (code or title fragment) to its code. */
export function resolveSubjectCode(query: string): SubjectCode | undefined {
  const q = query.trim().toLowerCase()
  if (!q) return undefined

  // Direct code match (also tolerate an unpadded code like "501").
  const asCode = SUBJECT_CODES.find((c) => c === q || c === q.padStart(6, "0"))
  if (asCode) return asCode

  // Title overlap in either direction.
  for (const code of SUBJECT_CODES) {
    const title = SUBJECTS[code].toLowerCase()
    if (title.includes(q) || q.includes(title)) return code
  }

  // Keyword heuristics.
  for (const [keyword, code] of Object.entries(KEYWORDS)) {
    if (q.includes(keyword)) return code
  }

  return undefined
}
