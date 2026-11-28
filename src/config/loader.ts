import { existsSync, readFileSync } from "node:fs"
import { parse as parseYaml, YAMLParseError } from "yaml"
import { ConfigError, type ConfigIssue, issuesFromZod } from "./errors.ts"
import { type ArgoLumeConfig, configSchema } from "./schema.ts"

const PLAINTEXT_SECRET_KEYS = new Set([
  "token",
  "authToken",
  "auth-token",
  "password",
  "apiToken",
  "bearerToken",
])

/** Finds credential-looking keys anywhere in the document. */
function findPlaintextSecrets(value: unknown, path: string[] = []): ConfigIssue[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => findPlaintextSecrets(v, [...path, `[${i}]`]))
  if (!value || typeof value !== "object") return []
  const issues: ConfigIssue[] = []
  for (const [key, child] of Object.entries(value)) {
    const childPath = [...path, key]
    if (PLAINTEXT_SECRET_KEYS.has(key)) {
      issues.push({
        path: childPath.join(".").replace(/\.\[/g, "["),
        message: "Plaintext credentials are not allowed in configuration files",
        hint: "Export the token in an environment variable and reference it with tokenEnv: MY_TOKEN_VAR",
      })
    } else {
      issues.push(...findPlaintextSecrets(child, childPath))
    }
  }
  return issues
}

export function parseYamlDocument(text: string, file: string): unknown {
  try {
    return parseYaml(text) ?? {}
  } catch (error) {
    if (error instanceof YAMLParseError) {
      const pos = error.linePos?.[0]
      throw new ConfigError(file, [
        {
          path: pos ? `line ${pos.line}, column ${pos.col}` : "",
          message: error.message.split("\n")[0] ?? "YAML syntax error",
          hint: "Fix the YAML syntax (indentation must use spaces).",
        },
      ])
    }
    throw error
  }
}

/** Validates an already-parsed config document. */
export function validateConfig(raw: unknown, file: string): ArgoLumeConfig {
  const secretIssues = findPlaintextSecrets(raw)
  if (secretIssues.length > 0) throw new ConfigError(file, secretIssues)
  const result = configSchema.safeParse(raw)
  if (!result.success) throw new ConfigError(file, issuesFromZod(result.error))
  return result.data
}

export interface LoadedConfig {
  config: ArgoLumeConfig
  /** Path of the file that was read, or undefined when defaults were used. */
  file?: string
}

export function loadConfig(file: string): LoadedConfig {
  if (!existsSync(file)) return { config: validateConfig({}, file) }
  const text = readFileSync(file, "utf8")
  return { config: validateConfig(parseYamlDocument(text, file), file), file }
}
