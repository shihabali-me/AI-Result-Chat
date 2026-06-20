import type { IncomingMessage, ServerResponse } from "node:http"

import { loadSheet } from "../lib/sheet.js"
import { ask } from "../lib/gemini.js"
import { logToSheet } from "../lib/log.js"

/**
 * /api/chat — the single serverless endpoint for the app.
 *
 * Thin transport layer: parse the request, load the (cached) Sheet rows, hand
 * them to the Gemini tool loop, return the reply. The handler is written against
 * the base Node http types so the exact same function runs on Vercel (whose
 * req/res extend these) and in the Vite dev middleware (see vite.config.ts).
 */

export interface ChatRequestBody {
  message?: unknown
  name?: unknown
  email?: unknown
}

/** Read the JSON body in a way that works on both Vercel and raw Node/Vite. */
async function readJsonBody(req: IncomingMessage): Promise<ChatRequestBody> {
  // Vercel pre-parses the body; reuse it if present.
  const preParsed = (req as IncomingMessage & { body?: unknown }).body
  if (preParsed !== undefined && preParsed !== null) {
    return typeof preParsed === "string"
      ? (JSON.parse(preParsed) as ChatRequestBody)
      : (preParsed as ChatRequestBody)
  }

  // Otherwise read the raw request stream (the Vite dev case).
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const raw = Buffer.concat(chunks).toString("utf8").trim()
  return raw ? (JSON.parse(raw) as ChatRequestBody) : {}
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.end(JSON.stringify(data))
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function cleanString(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" })
    return
  }

  let body: ChatRequestBody
  try {
    body = await readJsonBody(req)
  } catch {
    sendJson(res, 400, { error: "Invalid JSON body" })
    return
  }

  const message = cleanString(body.message, 500)
  if (!message) {
    sendJson(res, 400, { error: 'Missing "message"' })
    return
  }
  const name = cleanString(body.name, 200)
  const email = cleanString(body.email, 200)
  if (!name) {
    sendJson(res, 400, { error: 'Missing "name"' })
    return
  }
  if (!EMAIL_RE.test(email)) {
    sendJson(res, 400, { error: 'Invalid "email"' })
    return
  }

  try {
    const rows = await loadSheet()
    const reply = await ask(message, rows)
    void logToSheet({
      timestamp: new Date().toISOString(),
      name,
      email,
      question: message,
      reply,
    }).catch((err) => {
      console.warn("/api/chat log failed:", err)
    })
    sendJson(res, 200, { reply })
  } catch (err) {
    console.error("/api/chat error:", err)
    sendJson(res, 500, {
      error: "Sorry, something went wrong while answering. Please try again.",
    })
  }
}
