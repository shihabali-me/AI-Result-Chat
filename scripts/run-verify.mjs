// Runs a TypeScript verify script through Vite's SSR loader, so we can execute
// the server-side lib/ code (TS, googleapis) without an extra TS runner.
import { createServer } from "vite"

const target = process.argv[2] ?? "/scripts/verify-phase2.ts"

const server = await createServer({
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "warn",
})

let code = 1
try {
  const mod = await server.ssrLoadModule(target)
  const failures = await mod.run()
  code = failures === 0 ? 0 : 1
} catch (err) {
  console.error("Verify failed:", err)
} finally {
  await server.close()
}

process.exit(code)
