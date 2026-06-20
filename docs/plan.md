# Result Chat App — Build Spec (for Claude Code)

> **Read this whole file before writing any code.** Build it phase by phase. After each phase,
> stop and let me verify before moving on.
>
> **What we are building:** A web app where a student types a name/registration and gets their
> LL.B Preliminary result, and can ask things like "who scored highest in Muslim Law". Works in
> Bangla, English, or mixed.
>
> **Stack (locked):** React (Vite + TypeScript) frontend + ONE Vercel serverless function
> (`/api/chat`, Node + TypeScript). Data lives in a private **Google Sheet** read via a Google
> **service account**. There is NO Laravel and NO separate database. Everything deploys to one
> free Vercel project.

---

## 0) Non-negotiable rules

1. **One Vercel project.** React at `/`, serverless function at `/api/chat`. The React frontend
   must NEVER call Gemini or Google Sheets directly — every request goes through `/api/chat`.
2. **Secrets only on the server.** `GEMINI_API_KEY` and the Google service account JSON live ONLY
   in Vercel Environment Variables, used inside the function. Nothing secret ends up in the React
   bundle. (A reviewer must be able to inspect the built JS and find no keys.)
3. **The AI never invents marks.** Gemini is used only to understand the question and phrase the
   answer. All numbers come from the Sheet via tool calls (function calling). Gemini receives only
   the matched 1–2 rows, never the full dataset.
4. **Sheet is the single source of truth + admin panel.** I edit the Sheet; the app reflects
   changes after the cache TTL. No seed files, no JSON copies of the data.
5. **Model:** `gemini-flash-lite`. Do not use a larger model.
6. Keep code simple, one concern per file. Small commits. No premature abstraction.

---

## 1) Manual prerequisites — I (the human) do these, NOT Claude Code

> Claude Code: assume these are done and read the values from env vars. Do not try to perform
> Google Cloud Console steps. If a value is missing, fail with a clear error message.

1. Google Cloud Console → create a project (or reuse one).
2. Enable **Google Sheets API** for that project.
3. Create a **Service Account** → create a **JSON key** → download it.
4. Open the result Google Sheet → Share → add the service account's email (looks like
   `name@project.iam.gserviceaccount.com`) as **Viewer**.
5. Get a **Gemini API key** from Google AI Studio (auth key; restricted to Gemini API).
6. Put all values into Vercel Environment Variables (and `.env.local` for local dev). See §5.

---

## 2) Sheet structure (read-only)

The data sheet has a title row, then a header row, then data. Header columns, in order:

```
Serial No | Registration No | Student Name | 000501 | 000502 | 000503 |
000504 | 000505 | 000506 | 000507 | Total | Result
```

- Marks cells are numbers, or the strings `AA` (absent) / `RR` / `WE` (withheld). Treat
  non-numeric as "no mark" for math, but keep the literal string for display.
- Some rows may have empty marks (a few results could not be read) — handle gracefully as
  "data not available for this student".

Subject code → title (hardcode in `lib/subjects.ts`):

```
000501 Jurisprudence
000502 Law of Contract & Tort
000503 Muslim Law
000504 Equity, Trust, Specific Relief & Hindu Law
000505 Constitutional Law of Bangladesh, UK and USA
000506 Labour Laws of Bangladesh
000507 Law of Taxation
```

---

## 3) Architecture / data flow

```
[React chat UI]
   | POST /api/chat { message }
   v
[Vercel function /api/chat]
   |  1. rows = loadSheet()        // googleapis + service account; module cache + TTL
   |  2. Gemini generateContent(message, tools)
   |        Gemini -> functionCall: get_student_result / top_in_subject / class_stats
   |  3. execute the tool against `rows` (in-memory)
   |  4. send functionResponse back to Gemini -> final natural-language answer
   v
[reply JSON] -> React renders the bubble
```

The dataset is ~201 rows (tiny). Load the whole Sheet once per cold start into memory, cache it
with a TTL so warm invocations don't refetch. The Sheet is fetched server-side only.

---

## 4) File structure

```
result-chat/
  api/
    chat.ts                 # serverless function (entry: default export handler)
  lib/                      # shared server code, imported by api/chat.ts
    sheet.ts                # loadSheet(): Row[]  (googleapis auth + parse + module cache/TTL)
    lookup.ts               # findByNameOrReg(), topInSubject(), classStats()
    gemini.ts               # ask(message, rows): runs Gemini + tool loop
    subjects.ts             # code -> title map
    types.ts                # Row, Mark types
  src/                      # React (Vite)
    App.tsx
    components/Chat.tsx
    components/MessageBubble.tsx
    lib/api.ts              # postChat(message) -> fetch('/api/chat')
    index.css               # Tailwind
  index.html
  vite.config.ts
  vercel.json               # only if routing/build config needed
  package.json
  .env.local                # local only, gitignored
  .gitignore                # must include .env.local
  docs/plan.md              # this file
```

Dependencies: `googleapis` (Sheets read). Gemini needs no SDK — call the REST endpoint with
`fetch`. Tailwind for styling.

---

## 5) Environment variables (Vercel dashboard + `.env.local`)

```
GEMINI_API_KEY=AIza...
GEMINI_MODEL=gemini-flash-lite
GOOGLE_SHEET_ID=<id from the sheet URL>
GOOGLE_SHEET_RANGE=Sheet1!A3:L            # data rows only (skip title+header)
GOOGLE_SERVICE_ACCOUNT_JSON={...}         # full service account JSON, single line/escaped
SHEET_CACHE_TTL_SECONDS=300
```

`.env.local` must be in `.gitignore`. Real values go only in the Vercel dashboard.

---

## 6) Build phases — implement ONE per session, then stop

### Phase 1 — Skeleton (no Sheet, no Gemini)
- `npm create vite@latest result-chat -- --template react-ts`; add Tailwind.
- `src/components/Chat.tsx`: message list + input, send on Enter, loading state (use hardcoded
  echo reply for now).
- `api/chat.ts`: read `{message}`, return `{ reply: "echo: " + message }`.
- Verify locally with `vercel dev` that the UI calls `/api/chat` and shows the echo.
- **Stop condition:** chat UI works end to end against the echo function.

### Phase 2 — Sheet load + lookup (no Gemini)
- `lib/sheet.ts`: authenticate with `GOOGLE_SERVICE_ACCOUNT_JSON` via `googleapis`, read
  `GOOGLE_SHEET_RANGE`, parse into `Row[]` (serial, registration, name, marks{000501..000507},
  total, result, plus `nameNormalized` = lowercased/trimmed). Module-scope cache + TTL refetch.
- `lib/lookup.ts`:
  - `findByNameOrReg(rows, q)`: exact registration → exact normalized name → substring →
    closest by Levenshtein (with a sensible threshold; if multiple close, return a short
    candidate list so the caller can ask "did you mean…").
  - `topInSubject(rows, code, limit=1)`.
  - `classStats(rows)`: counts of pass / fail / not-appeared, highest total, average total.
- Temporarily expose a `/api/_debug` or log to confirm: "MD. SHIHAB ALI" → serial 135, total 332,
  Second Division.
- **Stop condition:** lookups return correct data from the live Sheet.

### Phase 3 — Gemini + tool use (main path)
- `lib/gemini.ts` `ask(message, rows)`:
  - Call Gemini `generateContent` (model from `GEMINI_MODEL`) with
    `tools: [{ functionDeclarations: [...] }]`.
  - Declare: `get_student_result(query: string)`, `top_in_subject(subject_code: enum,
    limit?: number)`, `class_stats()`.
  - Tool loop: on `functionCall`, run the matching `lib/lookup` function against `rows`, send the
    result back as a `functionResponse`, repeat until Gemini returns final text.
  - System instruction: *"You are a college result assistant. Only state data returned by the
    tools — never invent marks, names, or ranks. Reply in the same language the user used (Bangla,
    English, or mixed). If data is not found, say so politely."*
- `api/chat.ts`: `rows = await loadSheet(); reply = await ask(message, rows);` → `{ reply }`.
- **Stop condition:** correct answers in Bangla AND English; numbers always match the Sheet.

### Phase 4 — Polish + guard — DONE
- React: loading spinner, error states, mobile-friendly layout, auto-scroll to newest.
- Input validation (max ~500 chars).
- Lightweight per-IP rate guard (in-memory counter, or Vercel KV if easy).
- Short response cache for identical normalized queries (saves Gemini calls).
- Handle rows with missing marks → "result data not available for this student".
- Added first-load session-only identity capture (name + email) before chat access.
- `/api/chat` now accepts `{ message, name, email }`, keeps identity out of Gemini, and logs
  `timestamp | name | email | question | reply` to the Sheet `Logs` tab in a non-blocking
  fire-and-forget write.
- **Stop condition:** robust on mobile, abuse-resistant, no crashes on odd input.

### Phase 5 — Deploy
- Push to GitHub; import into Vercel.
- Set all env vars from §5 in the Vercel dashboard.
- Confirm the Sheet is shared with the service account email (Viewer).
- Deploy; test the live URL with Bangla + English questions and a typo.
- Confirm built JS contains no secrets.
- **Stop condition:** live Vercel URL fully working.

---

## 7) Acceptance criteria

- [ ] "MD. SHIHAB ALI er result dao" → serial 135, total 332, Second Division (from Sheet).
- [ ] "Muslim Law e ke beshi peyeche?" → top student in 000503.
- [ ] "how many passed?" (English) → class stats, answered in English.
- [ ] Typo "shihab" → fuzzy-matches the right student.
- [ ] Editing a number in the Sheet shows up in the app after the cache TTL.
- [ ] No `GEMINI_API_KEY` / service-account JSON in the React bundle.
- [ ] Works well on a phone.
- [ ] Deployed Vercel URL works.

---

## 8) How I'll drive Claude Code

1. Repo created, this file at `docs/plan.md`, env vars set per §5.
2. I'll say: *"Read docs/plan.md. Implement Phase 1 only. Run with `vercel dev` and stop when the
   echo works."* Then I verify, then ask for the next phase.
3. One phase = one session + one commit. If context runs low, write
   `docs/ai-context/handoff-<date>.md` and resume from it next session.
4. Phase 3: before using the real Gemini key, test the tool loop with a fake `rows` array.
5. Never commit secrets. `.env.local` stays gitignored; real values only in the Vercel dashboard.

---

## Cost & privacy
- Hosting: Vercel free (frontend + function). Data: Google Sheet (free). Gemini: free tier,
  `gemini-flash-lite`, ~$0 at this volume.
- Privacy: Sheet stays private (shared only with the service account). Only the matched 1–2 rows
  are ever sent to Gemini, never the full dataset.
