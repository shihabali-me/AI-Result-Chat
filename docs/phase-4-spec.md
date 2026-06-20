# Result Chat App — Phase 4 Spec (Polish + Identity + Logging)

> Read this fully before coding. This is a self-contained task spec for an existing project.
> Implement **Phase 4 only**. Make small, focused commits. Stop after Phase 4 is done & verified.
> Do NOT touch Phases 1–3 logic (Sheet load, lookup, Gemini tool loop) except where this spec says.

---

## Project context (what already exists & works)

A result-chat web app for **Rajshahi Law College — LL.B Preliminary Result, 2023–24 Session**
(201 students / 202 rows). Users type a student name or registration number and ask questions
in Bangla / English / mixed; the app answers from a private Google Sheet via Gemini.

**Tech stack (LOCKED — do not change):**
- Frontend: React (Vite + TypeScript) + Tailwind v4 + shadcn/ui
- Backend: ONE Vercel serverless function (`api/chat.ts`, Node + TS). No Laravel, no database.
- Data source: a private Google Sheet read via a service account (`googleapis`)
- AI: Google Gemini, model `gemini-flash-lite-latest`
- Deploy target: a single Vercel project (deploy happens in Phase 5, not now)

**Core rules (must not break):**
1. ONE Vercel project: React (`/`) + function (`/api/chat`). React never calls Gemini/Sheet
   directly — everything goes through `/api/chat`.
2. Secrets only on the server (`GEMINI_API_KEY`, service-account JSON). No secret in the React
   bundle. (Exception: identity name/email is user-entered, not a secret.)
3. AI never fabricates marks. Gemini only interprets questions + writes replies; all numbers
   come from Sheet tool calls. Only matched rows are sent to Gemini, never the full dataset.
4. Sheet = single source of truth.
5. Code simple, one file = one concern, small commits. Prefer simple over over-engineered;
   follow existing codebase conventions over functionally-correct-but-inconsistent code.

**Current file structure (Phases 1–3 + header done):**
```
result-chat/
  api/chat.ts              # parse -> loadSheet() -> ask() -> { reply }
  lib/
    sheet.ts               # loadSheet(): Row[]  (googleapis auth + parse + module cache/TTL)
    lookup.ts              # findByNameOrReg (fuzzy), topInSubject, classStats (+ division breakdown)
    gemini.ts              # ask(message, rows): Gemini generateContent + tool loop
    subjects.ts            # code->title + resolveSubjectCode()
    types.ts               # Row, Mark, SubjectCode
  scripts/
    load-env.ts            # shared quote-preserving .env.local loader
    verify-phase2.ts, verify-phase3.ts, run-verify.mjs
  src/
    App.tsx                # centered, branded header + chat
    components/Chat.tsx, MessageBubble.tsx, ui/
    lib/api.ts             # postChat()
  docs/plan.md
  vite.config.ts           # dev middleware runs the /api/chat handler locally + loads .env.local
  .env.local               # gitignored (root)
  shihab-test-*.json       # service account JSON, gitignored
```

**Env vars (`.env.local`, root, gitignored):**
```
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-flash-lite-latest
GOOGLE_SHEET_ID=19clR3-yUIbHZWWX9Cd_B6XXdX7AitfD7KXeSGvVR7aw
GOOGLE_SHEET_RANGE='LL.B Preliminary Result'!A3:L   # single quotes required (tab name has space + dot)
GOOGLE_SERVICE_ACCOUNT_JSON=<base64 of service-account JSON; raw JSON also accepted as fallback>
SHEET_CACHE_TTL_SECONDS=300
```
Notes that matter:
- `GOOGLE_SERVICE_ACCOUNT_JSON` is base64-encoded (decode with `Buffer.from(env, 'base64')`)
  to avoid `private_key` `\n` escaping issues. Raw JSON is also accepted as a fallback.
- `.env.local` values must be single-line. A custom loader (`scripts/load-env.ts`) preserves
  quotes — Node's built-in `--env-file` mangled the quoted range line, hence the custom loader.
- The service account (`llb-result-chat@shihab-test.iam.gserviceaccount.com`) has **Editor**
  access on the Sheet, so it can append log rows.

**Dev note:** `vercel dev` is not available in this environment; a Vite dev middleware runs the
same `/api/chat` handler locally and loads `.env.local`. The handler runs as a real Vercel
function in production. Keep this working.

---

## Phase 4 — what to build

Four things: (A) identity capture, (B) question logging to the Sheet, (C) chat UI polish,
(D) keep `api/chat.ts` thin. Details below.

### A. Identity capture (name + email — NO OAuth)

- On first load, show a small modal / gate screen asking for **name** and **email**.
- Validation: name non-empty (trimmed); email must match a basic email format. Show inline
  errors; disable submit until valid.
- The chat is **locked/gated** until the form is submitted.
- Store `{ name, email }` in React state for the session (no localStorage — not supported in
  this artifact/runtime; just in-memory state is fine). Do not re-ask on every message.
- Send `{ message, name, email }` in the body of every `POST /api/chat` request (extend the
  existing `postChat()` in `src/lib/api.ts`).
- Identity is **unverified by design** (this is intentional — no Google login). The server
  should still treat the values defensively (trim, cap length, never use them in a tool call or
  send them to Gemini — they are for logging only).
- Add a one-line notice in the modal: that the user's name, email, and questions are logged.

### B. Question logging to the Sheet (server-side, NON-BLOCKING)

- Create `lib/log.ts` exporting something like `logToSheet({ timestamp, name, email, question, reply })`.
- It appends a row to a **`Logs` tab** in the SAME Sheet (`GOOGLE_SHEET_ID`), range `Logs!A:E`,
  columns in this order: `timestamp | name | email | question | reply`.
  - `timestamp`: ISO string (server time).
  - Use the same `googleapis` auth as `lib/sheet.ts` (reuse the auth/client setup; do not
    duplicate credential parsing — factor it out or import it).
  - Use `sheets.spreadsheets.values.append` with `valueInputOption: 'RAW'` (so a question that
    starts with `=` is not interpreted as a formula).
- Call `logToSheet(...)` from `api/chat.ts` **after** the reply is ready, but **NON-BLOCKING**:
  the user's reply must be returned without waiting for the log write, and a log failure must
  never throw, delay, or break the response. (Fire-and-forget with a `.catch()` that swallows /
  console.warns the error is fine. Do not `await` it before returning the reply.)
- Trim + cap the logged `name`/`email`/`question` to sane lengths (e.g. name/email 200 chars,
  question 2000 chars) to avoid junk.
- The **`Logs` tab will be created manually in the Sheet beforehand** (header row:
  `timestamp | name | email | question | reply`). Your code only appends data rows; it does not
  need to create the tab or write the header. If the tab is missing, the append will error —
  that's acceptable because logging is non-blocking and must not break chat.

### C. Chat UI polish (`src/`)

- **Loading state:** while awaiting `/api/chat`, show a loading indicator (typing dots /
  spinner) in the chat; disable the send button.
- **Error state:** on network/API failure (incl. 4xx/5xx), show a friendly inline error message
  in the chat instead of crashing; let the user retry.
- **Input length cap:** cap the chat input (e.g. 500 chars); show a subtle counter or just
  prevent over-typing.
- **Simple client rate guard:** prevent spamming — e.g. ignore a new send while one is in
  flight, and/or a small min-interval between sends. Keep it simple; no server-side rate infra.
- **Response cache (in-memory):** if the exact same question (normalized: trimmed + lowercased)
  is asked again in the session, serve the cached reply instead of re-calling the API. In-memory
  only (React state / a Map). Do NOT use localStorage/sessionStorage.
- **Missing-marks display:** when a student's marks are empty / `AA` / `WE` / `RR`, the reply
  should read naturally (this is mostly handled by Gemini + lib already; just make sure the UI
  renders such replies cleanly and any "data nei" case looks intentional, not broken).

### D. Keep `api/chat.ts` thin

- The handler should stay small: parse + validate body, call `ask()` (Phases 1–3), fire the
  non-blocking log, return `{ reply }`. Put logging logic in `lib/log.ts`, not inline.

---

## Acceptance criteria (verify before stopping)

1. First load shows the name+email modal; chat is locked until valid name + email submitted.
2. Email/name validation works (rejects empty name, rejects malformed email).
3. After submitting, asking "MD. SHIHAB ALI er result dao" still returns serial 135, total 332,
   Second Division (Phases 1–3 unbroken).
4. Each chat appends one row to the `Logs` tab with `timestamp, name, email, question, reply`
   in the right columns.
5. If the `Logs` tab is renamed/removed (simulating a log failure), the chat **still replies
   normally** — logging failure does not break or visibly delay the response.
6. Loading indicator shows during the request; friendly error shows on a forced failure.
7. Asking the exact same question twice in a session does not double-call the API (cache hit).
8. Input is capped; spamming send while a request is in flight is prevented.
9. `npm run build` is clean; no secrets in the client bundle (name/email are user input, fine;
   `GEMINI_API_KEY` / service-account JSON must not appear in `src/` or the bundle).

## Suggested verification
- Add a small note / extend an existing verify script if it helps, but manual end-to-end
  testing through the chat UI + checking the Sheet `Logs` tab is sufficient for Phase 4.

## After Phase 4
- Update `docs/plan.md` to mark Phase 4 done and note the identity-capture + logging design.
- Phase 5 (deploy) is next, not part of this task. (When deploying: set the same env vars in
  Vercel — keep `GOOGLE_SHEET_RANGE` single-quoted and `GOOGLE_SERVICE_ACCOUNT_JSON` base64.)

## Privacy note (for the implementer's awareness)
Logging captures classmates' names, emails, and their questions (which may reference other
students' results). This is intentional per the owner's decision; the modal discloses it.
Keep the Sheet private (only the service account is shared).
