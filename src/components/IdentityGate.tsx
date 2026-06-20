import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export interface UserIdentity {
  name: string
  email: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateName(name: string): string {
  return name.trim() ? "" : "Name is required."
}

function validateEmail(email: string): string {
  const value = email.trim()
  if (!value) return "Email is required."
  return EMAIL_RE.test(value) ? "" : "Enter a valid email address."
}

export function IdentityGate({
  onSubmit,
}: {
  onSubmit: (identity: UserIdentity) => void
}) {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [touched, setTouched] = useState({ name: false, email: false })

  const nameError = validateName(name)
  const emailError = validateEmail(email)
  const canSubmit = !nameError && !emailError

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setTouched({ name: true, email: true })
    if (!canSubmit) return
    onSubmit({ name: name.trim(), email: email.trim() })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 px-4 backdrop-blur-sm">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-lg"
        aria-label="Visitor identity"
      >
        <h2 className="text-center text-lg font-semibold tracking-tight">
          Before you start
        </h2>
        <p className="mt-1 text-center text-sm text-muted-foreground">
          Enter your name and email to use the AI result chat for Rajshahi Law
          College — LL.B Preliminary Result, 2023–24 Session.
        </p>

        <div className="mt-4 space-y-3">
          <label className="block text-sm font-medium">
            Name
            <Input
              className="mt-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
              aria-invalid={touched.name && Boolean(nameError)}
              autoFocus
            />
            {touched.name && nameError && (
              <span className="mt-1 block text-xs text-destructive">{nameError}</span>
            )}
          </label>

          <label className="block text-sm font-medium">
            Email
            <Input
              className="mt-1"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
              aria-invalid={touched.email && Boolean(emailError)}
            />
            {touched.email && emailError && (
              <span className="mt-1 block text-xs text-destructive">{emailError}</span>
            )}
          </label>
        </div>

        <p className="mt-4 text-xs text-muted-foreground">
          Your name, email, and questions are logged.
        </p>

        <Button className="mt-4 w-full" type="submit" disabled={!canSubmit}>
          Start Chat
        </Button>
      </form>
    </div>
  )
}
