import { SUBJECT_CODES, type Mark, type Row, type SubjectCode } from "./types.js"
import { SUBJECTS } from "./subjects.js"
import { classStats, findByNameOrReg, topInSubject } from "./lookup.js"

/**
 * Gemini integration: understands the question and phrases the answer, while
 * ALL numbers come from the Sheet via tool calls. Gemini only ever receives the
 * matched rows a tool returns — never the full dataset. No SDK; plain REST.
 */

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
const DEFAULT_MODEL = "gemini-flash-lite-latest"
const MAX_TOOL_ROUNDS = 5

const SYSTEM_INSTRUCTION = `You are a college result assistant for the LL.B Preliminary examination.

Rules:
- Only state data returned by the tools. Never invent or guess marks, names, ranks, totals, or results.
- Reply in the same language the user used (Bangla, English, or a mix), matching their script.
- Use get_student_result for a specific person (by name or registration number).
- Use top_in_subject for "who scored highest / top in <subject>" questions, mapping the named subject to its code:
  000501 Jurisprudence, 000502 Law of Contract & Tort, 000503 Muslim Law,
  000504 Equity, Trust, Specific Relief & Hindu Law,
  000505 Constitutional Law of Bangladesh, UK and USA,
  000506 Labour Laws of Bangladesh, 000507 Law of Taxation.
- Use class_stats for overall questions: how many passed/failed/did not appear, how many got First/Second/Third Division (from its breakdown), the highest total, and the class average.
- If a lookup returns candidates instead of a single match, ask which one they meant and list the names.
- If no data is found, say so politely. Keep answers concise and friendly.`

const TOOLS = [
  {
    function_declarations: [
      {
        name: "get_student_result",
        description:
          "Look up a single student's full result by their name (any language) or registration number.",
        parameters: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "Student name or registration number, as the user wrote it.",
            },
          },
          required: ["query"],
        },
      },
      {
        name: "top_in_subject",
        description: "Get the highest scorer(s) in one subject.",
        parameters: {
          type: "object",
          properties: {
            subject_code: {
              type: "string",
              enum: [...SUBJECT_CODES],
              description: "The six-digit subject code.",
            },
            limit: {
              type: "integer",
              description: "How many top students to return (default 1).",
            },
          },
          required: ["subject_code"],
        },
      },
      {
        name: "class_stats",
        description:
          "Overall class statistics: counts passed / failed / not appeared, a division-wise " +
          "breakdown (First / Second / Third Division), highest total, and average total.",
        parameters: { type: "object", properties: {} },
      },
    ],
  },
]

// --- Gemini wire types (only the fields we use) ---
interface FunctionCall {
  name: string
  args?: Record<string, unknown>
  id?: string
}
interface Part {
  text?: string
  functionCall?: FunctionCall
  functionResponse?: { name: string; id?: string; response: Record<string, unknown> }
  // Preserved verbatim across turns for thinking models.
  thoughtSignature?: string
}
interface Content {
  role: "user" | "model"
  parts: Part[]
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

function marksByTitle(row: Row): Record<string, Mark> {
  const out: Record<string, Mark> = {}
  for (const code of SUBJECT_CODES) out[SUBJECTS[code]] = row.marks[code]
  return out
}

/** Run one tool against the in-memory rows; returns a compact, model-friendly object. */
function executeTool(
  name: string,
  args: Record<string, unknown>,
  rows: Row[],
): Record<string, unknown> {
  switch (name) {
    case "get_student_result": {
      const result = findByNameOrReg(rows, String(args.query ?? ""))
      if (result.kind === "match") {
        const r = result.row
        return {
          found: true,
          student: {
            serial: r.serial,
            registration: r.registration,
            name: r.name,
            marks: marksByTitle(r),
            total: r.total,
            result: r.result,
          },
        }
      }
      if (result.kind === "candidates") {
        return {
          found: false,
          candidates: result.candidates.map((r) => ({
            name: r.name,
            registration: r.registration,
            serial: r.serial,
          })),
        }
      }
      return { found: false, message: "No student matched that name or registration." }
    }

    case "top_in_subject": {
      const code = String(args.subject_code ?? "") as SubjectCode
      if (!SUBJECT_CODES.includes(code)) {
        return { error: `Unknown subject_code: ${String(args.subject_code)}` }
      }
      const rawLimit = Number(args.limit)
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 1
      return {
        subject: { code, title: SUBJECTS[code] },
        top: topInSubject(rows, code, limit).map((t) => ({
          name: t.row.name,
          serial: t.row.serial,
          mark: t.mark,
        })),
      }
    }

    case "class_stats":
      return { ...classStats(rows) }

    default:
      return { error: `Unknown tool: ${name}` }
  }
}

async function generateContent(
  url: string,
  apiKey: string,
  contents: Content[],
): Promise<Content | undefined> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents,
      tools: TOOLS,
    }),
  })
  if (!res.ok) {
    const detail = await res.text()
    throw new Error(`Gemini API error ${res.status}: ${detail.slice(0, 500)}`)
  }
  const data = (await res.json()) as { candidates?: { content?: Content }[] }
  return data.candidates?.[0]?.content
}

/**
 * Ask Gemini a question, running the function-calling tool loop against `rows`.
 * Returns the final natural-language answer text.
 */
export async function ask(message: string, rows: Row[]): Promise<string> {
  const apiKey = requireEnv("GEMINI_API_KEY")
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL
  const url = `${API_BASE}/${model}:generateContent`

  const contents: Content[] = [{ role: "user", parts: [{ text: message }] }]

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const content = await generateContent(url, apiKey, contents)
    const parts = content?.parts ?? []
    const calls = parts.filter((p): p is Part & { functionCall: FunctionCall } =>
      Boolean(p.functionCall),
    )

    if (calls.length === 0) {
      const text = parts
        .map((p) => p.text ?? "")
        .join("")
        .trim()
      return text || "Sorry, I couldn't find an answer to that."
    }

    // Keep the model's turn verbatim (preserves call ids + thoughtSignature)...
    contents.push({ role: "model", parts })
    // ...then answer each call with tool output.
    contents.push({
      role: "user",
      parts: calls.map((p) => ({
        functionResponse: {
          name: p.functionCall.name,
          id: p.functionCall.id,
          response: executeTool(p.functionCall.name, p.functionCall.args ?? {}, rows),
        },
      })),
    })
  }

  throw new Error("Gemini tool loop exceeded the maximum number of rounds.")
}
