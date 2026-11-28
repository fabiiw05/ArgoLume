import { existsSync, readFileSync } from "node:fs"
import { ConfigError } from "../config/errors.ts"
import { parseYamlDocument } from "../config/loader.ts"
import { buildKeymap, type KeybindingOverrides, type Keymap } from "./resolver.ts"

export function loadKeymap(file: string): Keymap {
  if (!existsSync(file)) return buildKeymap()
  const raw = parseYamlDocument(readFileSync(file, "utf8"), file)
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ConfigError(file, [{ path: "", message: "Expected a mapping of scope → action → keys" }])
  }
  return buildKeymap(raw as KeybindingOverrides, file)
}
