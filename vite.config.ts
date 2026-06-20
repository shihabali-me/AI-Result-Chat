import path from "path"
import { defineConfig, type Plugin } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import chatHandler from "./api/chat"
import { loadEnvFile } from "./scripts/load-env"

// Serve the Vercel function at /api/chat during `vite dev` so the app works
// end to end locally without the Vercel CLI. Production uses the same handler.
function devApiChat(): Plugin {
  return {
    name: "dev-api-chat",
    configureServer(server) {
      // The handler reads secrets from process.env; Vercel injects them in prod,
      // so load .env.local ourselves for local dev.
      loadEnvFile(path.resolve(__dirname, ".env.local"))
      server.middlewares.use("/api/chat", (req, res) => {
        void chatHandler(req, res)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), devApiChat()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
})
