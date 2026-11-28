/**
 * Pure masking helpers for Secret resources. Applied by the Diff and
 * Manifest tab builders whenever `maskSecrets` is enabled (the default).
 */

export const SECRET_MASK = "••••••"

export function isSecretKind(kind: string | undefined): boolean {
  return (kind ?? "").toLowerCase() === "secret"
}

/** Masks the value half of a `key: value` diff line, only when its resource is a Secret. */
export function maskSecretDiffLine(text: string, kind: string | undefined): string {
  if (!isSecretKind(kind)) return text
  const match = text.match(/^(\s*)([\w./-]+):(\s*)(.+)$/)
  if (!match) return text
  const [, indent, key, sep] = match
  return `${indent}${key}:${sep}${SECRET_MASK}`
}

/** Masks values under `data:`/`stringData:` in a Secret's YAML or JSON manifest text. */
export function maskManifestText(text: string, kind: string | undefined): string {
  if (!isSecretKind(kind) || !text) return text
  return text.trimStart().startsWith("{") ? maskJsonManifest(text) : maskYamlManifest(text)
}

function maskYamlManifest(text: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n"
  const lines = text.split(/\r\n|\n/)
  let sectionIndent = -1
  const out = lines.map((line) => {
    const section = line.match(/^(\s*)(data|stringData):\s*$/)
    if (section) {
      sectionIndent = (section[1] ?? "").length
      return line
    }
    if (sectionIndent < 0 || line.trim() === "") return line
    const indent = (line.match(/^(\s*)/)?.[1] ?? "").length
    if (indent <= sectionIndent) {
      sectionIndent = -1
      return line
    }
    const kv = line.match(/^(\s*)([\w./-]+):(\s*)(.+)$/)
    return kv ? `${kv[1]}${kv[2]}:${kv[3]}${SECRET_MASK}` : line
  })
  return out.join(eol)
}

function maskJsonManifest(text: string): string {
  return text.replace(/"(data|stringData)"(\s*:\s*)\{([^}]*)\}/gs, (_full, key, sep, body) => {
    const masked = body.replace(/"([^"]+)"(\s*:\s*)"[^"]*"/g, `"$1"$2"${SECRET_MASK}"`)
    return `"${key}"${sep}{${masked}}`
  })
}
