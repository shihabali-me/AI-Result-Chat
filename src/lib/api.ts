export interface ChatReply {
  reply: string
}

export interface ChatIdentity {
  name: string
  email: string
}

/** POST a message to the serverless function and return its reply text. */
export async function postChat(message: string, identity: ChatIdentity): Promise<string> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, name: identity.name, email: identity.email }),
  })

  if (!res.ok) {
    let detail = ""
    try {
      const data = (await res.json()) as { error?: string }
      detail = data.error ?? ""
    } catch {
      // non-JSON error body; fall back to the status code below
    }
    throw new Error(detail || `Request failed (${res.status})`)
  }

  const data = (await res.json()) as ChatReply
  return data.reply
}
