import { createSheetsClient, requireEnv } from "./googleAuth.js"

const LOG_RANGE = "Logs!A:E"
const SHEETS_WRITE_SCOPE = "https://www.googleapis.com/auth/spreadsheets"

export interface LogEntry {
  timestamp: string
  name: string
  email: string
  question: string
  reply: string
}

function clean(value: string, max: number): string {
  return value.trim().replace(/\s+/g, " ").slice(0, max)
}

export function sanitizeLogEntry(entry: LogEntry): LogEntry {
  return {
    timestamp: entry.timestamp,
    name: clean(entry.name, 200),
    email: clean(entry.email, 200),
    question: clean(entry.question, 2000),
    reply: entry.reply.trim().slice(0, 5000),
  }
}

export async function logToSheet(entry: LogEntry): Promise<void> {
  const safe = sanitizeLogEntry(entry)
  const sheets = createSheetsClient([SHEETS_WRITE_SCOPE])

  await sheets.spreadsheets.values.append({
    spreadsheetId: requireEnv("GOOGLE_SHEET_ID"),
    range: LOG_RANGE,
    valueInputOption: "RAW",
    requestBody: {
      values: [[safe.timestamp, safe.name, safe.email, safe.question, safe.reply]],
    },
  })
}
