/**
 * Pure masking helpers for Secret resources. Applied by the Diff and
 * Manifest tab builders whenever `maskSecrets` is enabled (the default).
 */

export const SECRET_MASK = "••••••"

const KEY_VALUE = /^(\s*)([\w./-]+):(\s*)(.+)$/

export function isSecretKind(kind: string | undefined): boolean {
  return (kind ?? "").toLowerCase() === "secret"
}

/** Replaces the value half of a `key: value` line. Lines without one are returned unchanged. */
export function maskKeyValue(text: string): string {
  const match = text.match(KEY_VALUE)
  if (!match) return text
  const [, indent, key, sep] = match
  return `${indent}${key}:${sep}${SECRET_MASK}`
}

/** Masks the value half of a `key: value` diff line, only when its resource is a Secret. */
export function maskSecretDiffLine(text: string, kind: string | undefined): string {
  if (!isSecretKind(kind)) return text
  return maskKeyValue(text)
}

/** Masks values under `data:`/`stringData:` in a Secret's YAML or JSON manifest text. */
export function maskManifestText(text: string, kind: string | undefined): string {
  if (!isSecretKind(kind) || !text) return text
  return text.trimStart().startsWith("{") ? maskJsonManifest(text) : maskYamlManifest(text)
}

/**
 * Per-line flags marking the Secret values in a YAML manifest. The Diff tab
 * masks lines by position instead of masking the manifests before comparing
 * them: a changed Secret must still show up as a change, just without its
 * values.
 */
export function sensitiveManifestLines(text: string, kind: string | undefined): boolean[] {
  const lines = text.split(/\r\n|\n/)
  if (!isSecretKind(kind) || !text) return lines.map(() => false)
  return maskedSecretValues(lines).map((masked) => masked !== undefined)
}

/** Masked replacement per line, or `undefined` for lines that hold no Secret value. */
function maskedSecretValues(lines: readonly string[]): (string | undefined)[] {
  let sectionIndent = -1
  return lines.map((line) => {
    const section = line.match(/^(\s*)(data|stringData):\s*$/)
    if (section) {
      sectionIndent = (section[1] ?? "").length
      return undefined
    }
    if (sectionIndent < 0 || line.trim() === "") return undefined
    const indent = (line.match(/^(\s*)/)?.[1] ?? "").length
    if (indent <= sectionIndent) {
      sectionIndent = -1
      return undefined
    }
    return KEY_VALUE.test(line) ? maskKeyValue(line) : undefined
  })
}

function maskYamlManifest(text: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  const lines = text.split(/\r\n|\n/)
  const masked = maskedSecretValues(lines)
  return lines.map((line, i) => masked[i] ?? line).join(eol)
}

function maskJsonManifest(text: string): string {
  return text.replace(/"(data|stringData)"(\s*:\s*)\{([^}]*)\}/gs, (_full, key, sep, body) => {
    const masked = body.replace(/"([^"]+)"(\s*:\s*)"[^"]*"/g, `"$1"$2"${SECRET_MASK}"`)
    return `"${key}"${sep}{${masked}}`
  })
}
