const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" })

/** Terminal display width (East Asian wide chars and emoji count as 2). */
export function displayWidth(text: string): number {
  return Bun.stringWidth(text)
}

/** Truncates to a display width, appending an ellipsis when cut. */
export function truncate(text: string, width: number, ellipsis = "…"): string {
  if (width <= 0) return ""
  if (displayWidth(text) <= width) return text
  const ellipsisWidth = displayWidth(ellipsis)
  const limit = Math.max(0, width - ellipsisWidth)
  let out = ""
  let used = 0
  for (const { segment } of segmenter.segment(text)) {
    const w = displayWidth(segment)
    if (used + w > limit) break
    out += segment
    used += w
  }
  return ellipsisWidth <= width ? out + ellipsis : out
}

/** Pads (or truncates) to an exact display width. */
export function fit(text: string, width: number, align: "left" | "right" = "left"): string {
  const t = truncate(text, width)
  const pad = " ".repeat(Math.max(0, width - displayWidth(t)))
  return align === "left" ? t + pad : pad + t
}

/** Splits text into lines, dropping the empty element a trailing newline produces. */
export function splitLines(text: string): string[] {
  if (!text) return []
  const lines = text.split(/\r\n|\n/)
  if (lines[lines.length - 1] === "") lines.pop()
  return lines
}

/** Removes control characters that could corrupt the terminal. */
export function sanitize(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: intentionally stripping control chars
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "").replace(/\n/g, " ")
}
