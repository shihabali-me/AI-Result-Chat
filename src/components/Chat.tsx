import { useEffect, useRef, useState, type FormEvent } from "react"
import { Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { IdentityGate, type UserIdentity } from "@/components/IdentityGate"
import { MessageBubble, type ChatMessage } from "@/components/MessageBubble"
import { postChat } from "@/lib/api"

let messageCounter = 0
const nextId = () => `m${messageCounter++}`
const MAX_MESSAGE_LENGTH = 500
const SEND_INTERVAL_MS = 800

function normalizeQuestion(question: string): string {
  return question.trim().toLowerCase()
}

function TypingIndicator() {
  return (
    <div className="flex justify-start">
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-muted px-4 py-3">
        <span className="sr-only">Loading reply</span>
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.2s]" />
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.1s]" />
        <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
      </div>
    </div>
  )
}

export function Chat() {
  const [identity, setIdentity] = useState<UserIdentity | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const cacheRef = useRef(new Map<string, string>())
  const lastSendAtRef = useRef(0)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    requestAnimationFrame(() =>
      bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
    )
  }, [messages, loading])

  async function send() {
    const text = input.trim()
    if (!text || loading || !identity) return

    const now = Date.now()
    if (now - lastSendAtRef.current < SEND_INTERVAL_MS) return
    lastSendAtRef.current = now

    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: "user", content: text },
    ])
    setInput("")

    const cacheKey = normalizeQuestion(text)
    const cachedReply = cacheRef.current.get(cacheKey)
    if (cachedReply) {
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "assistant", content: cachedReply },
      ])
      return
    }

    try {
      setLoading(true)
      const reply = await postChat(text, identity)
      cacheRef.current.set(cacheKey, reply)
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "assistant", content: reply },
      ])
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Please try again."
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "error",
          content: `I could not get a reply from the result service. ${detail}`,
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void send()
  }

  return (
    <div className="flex min-h-dvh justify-center px-4">
      {!identity && <IdentityGate onSubmit={setIdentity} />}
      <div className="flex h-dvh w-full max-w-2xl flex-col py-4">
        <header className="pb-3 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Result Chat</h1>
          <p className="mt-0.5 text-sm">
            Rajshahi Law College
            <span className="hidden sm:inline"> — </span>
            <br className="sm:hidden" />
            LL.B Preliminary Result, 2023–24 Session
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground/70">
            Creator: Md. Shihab Ali
            <span className="hidden sm:inline"> · </span>
            <br className="sm:hidden" />
            Full-Stack Software Engineer @ MoveOn
          </p>
        </header>

        <ScrollArea className="flex-1 rounded-xl border">
          <div className="flex flex-col gap-3 p-4">
            {messages.length === 0 && (
              <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                Ask for a result, e.g. “MD. SHIHAB ALI er result dao”.
              </p>
            )}
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} />
            ))}
            {loading && <TypingIndicator />}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>

        <form onSubmit={onSubmit} className="pt-3">
          <div className="flex items-center gap-2">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your question…"
              disabled={loading || !identity}
              maxLength={MAX_MESSAGE_LENGTH}
              aria-describedby="message-counter"
            />
            <Button
              type="submit"
              disabled={loading || !identity || !input.trim()}
              size="icon"
              aria-label="Send"
            >
              <Send />
            </Button>
          </div>
          <div
            id="message-counter"
            className="mt-1 text-right text-xs text-muted-foreground"
          >
            {input.length}/{MAX_MESSAGE_LENGTH}
          </div>
        </form>
      </div>
    </div>
  )
}
