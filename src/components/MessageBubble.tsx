import { cn } from "@/lib/utils"

export interface ChatMessage {
  id: string
  role: "user" | "assistant" | "error"
  content: string
}

export function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user"
  const isError = message.role === "error"

  return (
    <div className={cn("flex w-full", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-4 py-2 text-sm break-words whitespace-pre-wrap",
          isUser
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : "rounded-bl-sm bg-muted text-foreground",
          isError && "border border-destructive/30 bg-destructive/10 text-destructive",
        )}
      >
        {message.content}
      </div>
    </div>
  )
}
