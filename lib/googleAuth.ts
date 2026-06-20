import { google } from "googleapis"

export function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

interface ServiceAccount {
  client_email: string
  private_key: string
}

/** GOOGLE_SERVICE_ACCOUNT_JSON is base64-encoded JSON (raw JSON also tolerated). */
function loadServiceAccount(): ServiceAccount {
  const raw = requireEnv("GOOGLE_SERVICE_ACCOUNT_JSON").trim()
  const decoded = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8")

  let parsed: ServiceAccount
  try {
    parsed = JSON.parse(decoded)
  } catch {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON (after base64 decode)")
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("Service account JSON is missing client_email or private_key")
  }
  return parsed
}

export function createSheetsClient(scopes: string[]) {
  const account = loadServiceAccount()
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: account.client_email,
      private_key: account.private_key,
    },
    scopes,
  })

  return google.sheets({ version: "v4", auth })
}
