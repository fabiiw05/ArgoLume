/**
 * Line diff between two texts, rendered as unified-diff lines.
 *
 * Argo CD removed the pre-computed `diff` field from `/managed-resources` in
 * v1.6, so the Diff tab has to compare `normalizedLiveState` against
 * `predictedLiveState` itself — the same pair the Argo CD Web UI diffs.
 *
 * The algorithm is Myers' greedy edit script, which is linear in the size of
 * the edit, after trimming the common prefix and suffix. Manifests are mostly
 * identical, so that path is what matters; a pathological comparison stops at
 * `maxEdits` and degrades to "whole block replaced" instead of running out of
 * memory.
 */

import { splitLines } from "../utils/text.ts"

export type TextDiffKind = "added" | "removed" | "context" | "hunk"

export interface TextDiffLine {
  kind: TextDiffKind
  /** Line content, without any `+`/`-` marker. Hunk headers carry their own text. */
  text: string
  /** 0-based line index in the old text; absent on added lines and hunk headers. */
  oldIndex?: number
  /** 0-based line index in the new text; absent on removed lines and hunk headers. */
  newIndex?: number
}

export interface TextDiffOptions {
  /** Unchanged lines kept on each side of a change. Default: 3. */
  context?: number
  /** Edit-script length at which the diff gives up and replaces the whole block. Default: 2000. */
  maxEdits?: number
}

const DEFAULT_CONTEXT = 3
const DEFAULT_MAX_EDITS = 2000

interface Op {
  kind: "added" | "removed" | "context"
  oldIndex?: number
  newIndex?: number
}

/** Unified diff of two texts. Returns an empty array when they are identical. */
export function unifiedDiff(oldText: string, newText: string, options: TextDiffOptions = {}): TextDiffLine[] {
  const oldLines = splitLines(oldText)
  const newLines = splitLines(newText)
  const ops = buildOps(oldLines, newLines, options.maxEdits ?? DEFAULT_MAX_EDITS)
  return toHunks(ops, oldLines, newLines, Math.max(0, options.context ?? DEFAULT_CONTEXT))
}

function buildOps(oldLines: readonly string[], newLines: readonly string[], maxEdits: number): Op[] {
  let start = 0
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) start++
  let oldEnd = oldLines.length
  let newEnd = newLines.length
  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--
    newEnd--
  }

  const ops: Op[] = []
  for (let i = 0; i < start; i++) ops.push({ kind: "context", oldIndex: i, newIndex: i })

  const middle = myers(oldLines.slice(start, oldEnd), newLines.slice(start, newEnd), maxEdits)
  if (middle) {
    for (const op of middle) {
      ops.push({
        kind: op.kind,
        oldIndex: op.oldIndex === undefined ? undefined : op.oldIndex + start,
        newIndex: op.newIndex === undefined ? undefined : op.newIndex + start,
      })
    }
  } else {
    for (let i = start; i < oldEnd; i++) ops.push({ kind: "removed", oldIndex: i })
    for (let i = start; i < newEnd; i++) ops.push({ kind: "added", newIndex: i })
  }

  for (let i = 0; oldEnd + i < oldLines.length; i++) {
    ops.push({ kind: "context", oldIndex: oldEnd + i, newIndex: newEnd + i })
  }
  return ops
}

/** Myers' greedy edit script, or `undefined` when it would exceed `maxEdits`. */
function myers(a: readonly string[], b: readonly string[], maxEdits: number): Op[] | undefined {
  const n = a.length
  const m = b.length
  if (n === 0 && m === 0) return []
  if (n === 0) return b.map((_, i) => ({ kind: "added" as const, newIndex: i }))
  if (m === 0) return a.map((_, i) => ({ kind: "removed" as const, oldIndex: i }))

  const max = Math.min(n + m, Math.max(1, maxEdits))
  const offset = max + 1
  const v = new Int32Array(2 * max + 3)
  const trace: Int32Array[] = []

  for (let d = 0; d <= max; d++) {
    trace.push(v.slice())
    for (let k = -d; k <= d; k += 2) {
      const left = v[k - 1 + offset] ?? 0
      const right = v[k + 1 + offset] ?? 0
      let x = k === -d || (k !== d && left < right) ? right : left + 1
      let y = x - k
      while (x < n && y < m && a[x] === b[y]) {
        x++
        y++
      }
      v[k + offset] = x
      if (x >= n && y >= m) return backtrack(trace, n, m, offset)
    }
  }
  return undefined
}

function backtrack(trace: readonly Int32Array[], n: number, m: number, offset: number): Op[] {
  const ops: Op[] = []
  let x = n
  let y = m
  for (let d = trace.length - 1; d >= 0; d--) {
    const v = trace[d]
    if (!v) break
    const k = x - y
    const left = v[k - 1 + offset] ?? 0
    const right = v[k + 1 + offset] ?? 0
    const prevK = k === -d || (k !== d && left < right) ? k + 1 : k - 1
    const prevX = v[prevK + offset] ?? 0
    const prevY = prevX - prevK
    while (x > prevX && y > prevY) {
      x--
      y--
      ops.push({ kind: "context", oldIndex: x, newIndex: y })
    }
    if (d === 0) break
    if (x === prevX) {
      y--
      ops.push({ kind: "added", newIndex: y })
    } else {
      x--
      ops.push({ kind: "removed", oldIndex: x })
    }
  }
  return ops.reverse()
}

/** Keeps only the changes plus `context` lines around them, each group behind an `@@` header. */
function toHunks(
  ops: readonly Op[],
  oldLines: readonly string[],
  newLines: readonly string[],
  context: number,
): TextDiffLine[] {
  const oldBefore: number[] = []
  const newBefore: number[] = []
  let oldCount = 0
  let newCount = 0
  const keep = ops.map(() => false)
  ops.forEach((op, i) => {
    oldBefore.push(oldCount)
    newBefore.push(newCount)
    if (op.kind !== "added") oldCount++
    if (op.kind !== "removed") newCount++
    if (op.kind === "context") return
    for (let j = Math.max(0, i - context); j <= Math.min(ops.length - 1, i + context); j++) keep[j] = true
  })

  const out: TextDiffLine[] = []
  let i = 0
  while (i < ops.length) {
    if (!keep[i]) {
      i++
      continue
    }
    let end = i
    while (end < ops.length && keep[end]) end++

    let oldSpan = 0
    let newSpan = 0
    for (let j = i; j < end; j++) {
      const op = ops[j]
      if (!op) continue
      if (op.kind !== "added") oldSpan++
      if (op.kind !== "removed") newSpan++
    }
    const oldStart = (oldBefore[i] ?? 0) + (oldSpan > 0 ? 1 : 0)
    const newStart = (newBefore[i] ?? 0) + (newSpan > 0 ? 1 : 0)
    out.push({ kind: "hunk", text: `@@ -${oldStart},${oldSpan} +${newStart},${newSpan} @@` })

    for (let j = i; j < end; j++) {
      const op = ops[j]
      if (!op) continue
      const text =
        op.kind === "added" ? (newLines[op.newIndex ?? -1] ?? "") : (oldLines[op.oldIndex ?? -1] ?? "")
      out.push({ kind: op.kind, text, oldIndex: op.oldIndex, newIndex: op.newIndex })
    }
    i = end
  }
  return out
}
