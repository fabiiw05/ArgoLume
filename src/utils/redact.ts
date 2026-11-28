const PATTERNS: [RegExp, string][] = [
  [/(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, "$1[REDACTED]"],
  [/(argocd\.token=)[^;\s]+/gi, "$1[REDACTED]"],
  [/("?(?:token|auth-token|authToken|password|refresh-token)"?\s*[:=]\s*"?)[^"\s,};]+/gi, "$1[REDACTED]"],
  // JWT-looking strings
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, "[REDACTED]"],
]

const secrets = new Set<string>()

/** Register a concrete secret value so it is always masked in output. */
export function registerSecret(value: string | undefined): void {
  if (value && value.length >= 4) secrets.add(value)
}

/** Mask credentials in arbitrary text before it reaches UI, logs or errors. */
export function redact(text: string): string {
  let out = text
  for (const secret of secrets) out = out.split(secret).join("[REDACTED]")
  for (const [re, replacement] of PATTERNS) out = out.replace(re, replacement)
  return out
}
