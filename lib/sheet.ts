import { SUBJECT_CODES, type Mark, type Row, type SubjectCode } from "./types.js"
import { normalizeName } from "./lookup.js"
import { createSheetsClient, requireEnv } from "./googleAuth.js"

interface SheetCache {
  rows: Row[]
  fetchedAt: number
}

// Module-scope cache: survives warm serverless invocations within the TTL.
let cache: SheetCache | null = null

/** Coerce a raw cell into a Mark: number, literal status string, or null. */
function parseMark(raw: unknown): Mark {
  const s = (raw ?? "").toString().trim()
  if (s === "") return null
  const n = Number(s)
  return Number.isFinite(n) ? n : s.toUpperCase()
}

/** Parse one sheet row (array of cells) into a Row, or null for a blank row. */
function parseRow(cells: unknown[]): Row | null {
  const cell = (i: number) => (cells[i] ?? "").toString().trim()
  const serial = cell(0)
  const registration = cell(1)
  const name = cell(2)
  if (!serial && !registration && !name) return null

  const marks = {} as Record<SubjectCode, Mark>
  SUBJECT_CODES.forEach((code, i) => {
    marks[code] = parseMark(cells[3 + i]) // columns D..J
  })

  return {
    serial,
    registration,
    name,
    nameNormalized: normalizeName(name),
    marks,
    total: parseMark(cells[10]), // column K
    result: cell(11), // column L
  }
}

async function fetchRows(): Promise<Row[]> {
  const sheets = createSheetsClient(["https://www.googleapis.com/auth/spreadsheets.readonly"])
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: requireEnv("GOOGLE_SHEET_ID"),
    range: requireEnv("GOOGLE_SHEET_RANGE"),
  })

  const values = res.data.values ?? []
  const rows: Row[] = []
  for (const cells of values) {
    const row = parseRow(cells as unknown[])
    if (row) rows.push(row)
  }
  return rows
}

function ttlMs(): number {
  const seconds = Number(process.env.SHEET_CACHE_TTL_SECONDS ?? "300")
  return (Number.isFinite(seconds) ? seconds : 300) * 1000
}

/** Load all data rows, served from the in-memory cache while within the TTL. */
export async function loadSheet(force = false): Promise<Row[]> {
  const now = Date.now()
  if (!force && cache && now - cache.fetchedAt < ttlMs()) {
    return cache.rows
  }
  const rows = await fetchRows()
  cache = { rows, fetchedAt: now }
  return rows
}
