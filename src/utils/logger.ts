import { appendFileSync, mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { redact } from "./redact.ts"

export type LogLevel = "debug" | "info" | "warn" | "error"
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export interface Logger {
  debug(message: string, data?: unknown): void
  info(message: string, data?: unknown): void
  warn(message: string, data?: unknown): void
  error(message: string, data?: unknown): void
}

/**
 * File logger. The terminal belongs to the TUI, so nothing is ever written to
 * stdout/stderr while it runs. Every line is passed through `redact`.
 */
export function createFileLogger(file: string | undefined, level: LogLevel): Logger {
  let ready = false
  const write = (lvl: LogLevel, message: string, data?: unknown) => {
    if (!file || ORDER[lvl] < ORDER[level]) return
    try {
      if (!ready) {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
        ready = true
      }
      let extra = ""
      if (data instanceof Error) extra = ` ${data.name}: ${data.message}`
      else if (data !== undefined) extra = ` ${JSON.stringify(data)}`
      appendFileSync(file, redact(`${new Date().toISOString()} ${lvl.toUpperCase()} ${message}${extra}\n`), {
        mode: 0o600,
      })
    } catch {
      // Logging must never break the UI.
    }
  }
  return {
    debug: (m, d) => write("debug", m, d),
    info: (m, d) => write("info", m, d),
    warn: (m, d) => write("warn", m, d),
    error: (m, d) => write("error", m, d),
  }
}
