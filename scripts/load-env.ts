import { readFileSync } from "node:fs"

/**
 * Load a dotenv-style file into process.env for local dev / verification.
 *
 * Deliberately minimal and quote-preserving: GOOGLE_SHEET_RANGE is
 * `'LL.B Preliminary Result'!A3:L` and those single quotes are valid A1
 * notation that must reach the Sheets API intact — Node's built-in
 * `--env-file` parser would strip them. Existing env vars win (so Vercel /
 * shell values are never overwritten).
 */
export function loadEnvFile(file: string): void {
  let text: string
  try {
    text = readFileSync(file, "utf8")
  } catch {
    return // no file — rely on the existing environment
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    if (!(key in process.env)) process.env[key] = trimmed.slice(eq + 1)
  }
}
