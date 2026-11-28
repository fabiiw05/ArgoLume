/**
 * Pure parser for Argo CD's unified-diff fragments (`ManagedResource.diff`).
 * These fragments may omit hunk headers and context lines entirely, so
 * every line is classified independently and nothing ever throws.
 */

export type DiffLineKind = "header" | "hunk" | "added" | "removed" | "context"

export interface DiffLine {
  kind: DiffLineKind
  /** Line content with any `+`/`-`/leading-space marker stripped. */
  text: string
}

export function parseUnifiedDiff(diff: string): DiffLine[] {
  if (!diff) return []
  const lines = diff.split(/\r\n|\n/)
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()
  return lines.map((line): DiffLine => {
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line === "---" || line === "+++")
      return { kind: "header", text: line }
    if (line.startsWith("@@")) return { kind: "hunk", text: line }
    if (line.startsWith("+")) return { kind: "added", text: line.slice(1) }
    if (line.startsWith("-")) return { kind: "removed", text: line.slice(1) }
    if (line.startsWith(" ")) return { kind: "context", text: line.slice(1) }
    return { kind: "context", text: line }
  })
}
