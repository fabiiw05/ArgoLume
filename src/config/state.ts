import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { z } from "zod"

/** Small persisted UI state (never credentials). */
const stateSchema = z.looseObject({
  lastContext: z.string().optional(),
  theme: z.string().optional(),
})

export type PersistedState = z.infer<typeof stateSchema>

export function readState(file: string): PersistedState {
  try {
    if (!existsSync(file)) return {}
    const parsed = stateSchema.safeParse(JSON.parse(readFileSync(file, "utf8")))
    return parsed.success ? parsed.data : {}
  } catch {
    return {}
  }
}

export function writeState(file: string, patch: PersistedState): void {
  try {
    const next = { ...readState(file), ...patch }
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = `${file}.tmp`
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 })
    renameSync(tmp, file)
  } catch {
    // Persisting UI state is best-effort and must never crash the TUI.
  }
}
