import type { z } from "zod"

export interface ConfigIssue {
  path: string
  message: string
  hint?: string
}

/** Invalid configuration. Rendered before the TUI starts so it is readable. */
export class ConfigError extends Error {
  constructor(
    readonly file: string,
    readonly issues: ConfigIssue[],
  ) {
    super(`Invalid configuration in ${file}`)
    this.name = "ConfigError"
  }

  format(): string {
    const lines = [`✖ ${this.message}`, ""]
    for (const issue of this.issues) {
      lines.push(`  • ${issue.path || "(root)"} — ${issue.message}`)
      if (issue.hint) lines.push(`    ↳ ${issue.hint}`)
    }
    lines.push("", "See docs/CONFIGURATION.md for the full reference.")
    return lines.join("\n")
  }
}

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`))
    .join("")
    .replace(/^\./, "")
}

function hintFor(issue: z.core.$ZodIssue): string | undefined {
  if (issue.code === "unrecognized_keys") {
    return `Remove or rename: ${issue.keys.join(", ")}`
  }
  if (issue.code === "invalid_type") return `Expected ${issue.expected}`
  if (issue.code === "invalid_value") return `Allowed values: ${issue.values.map(String).join(", ")}`
  return undefined
}

export function issuesFromZod(error: z.ZodError): ConfigIssue[] {
  return error.issues.map((issue) => ({
    path: formatPath(issue.path),
    message: issue.code === "unrecognized_keys" ? "Unknown setting" : issue.message,
    hint: hintFor(issue),
  }))
}
