/**
 * A single subject mark.
 *  - `number`  → a numeric mark
 *  - `string`  → a literal status kept for display (e.g. "AA" absent, "RR", "WE")
 *  - `null`    → no mark on file (cell empty / result not available)
 */
export type Mark = number | string | null

/** The seven subject codes, in sheet-column order (D..J). */
export const SUBJECT_CODES = [
  "000501",
  "000502",
  "000503",
  "000504",
  "000505",
  "000506",
  "000507",
] as const

export type SubjectCode = (typeof SUBJECT_CODES)[number]

/** One student row parsed from the result sheet. */
export interface Row {
  /** Serial No (column A), kept as a string to preserve any formatting. */
  serial: string
  /** Registration No (column B). */
  registration: string
  /** Student Name (column C), as written in the sheet. */
  name: string
  /** Lowercased, punctuation-stripped, whitespace-collapsed name — for matching. */
  nameNormalized: string
  /** Subject code → mark (columns D..J). */
  marks: Record<SubjectCode, Mark>
  /** Total (column K). */
  total: Mark
  /** Result text (column L), e.g. "Second Division", "Fail". */
  result: string
}
