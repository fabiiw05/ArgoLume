import { TextAttributes } from "@opentui/core"
import { useTheme } from "../../hooks/services.tsx"
import type { ThemeToken } from "../../themes/types.ts"
import { displayWidth, sanitize, truncate } from "../../utils/text.ts"

export interface Segment {
  text: string
  fg?: ThemeToken
  bg?: ThemeToken
  bold?: boolean
  dim?: boolean
}

export type Segments = Segment[]

/** Cuts a list of segments to a display width, adding an ellipsis on overflow. */
export function clipSegments(segments: Segments, width: number): Segments {
  const out: Segments = []
  let used = 0
  for (const seg of segments) {
    const text = sanitize(seg.text)
    const w = displayWidth(text)
    if (used + w <= width) {
      out.push({ ...seg, text })
      used += w
      continue
    }
    const room = width - used
    if (room > 0) out.push({ ...seg, text: truncate(text, room) })
    break
  }
  return out
}

export function segmentsWidth(segments: Segments): number {
  return segments.reduce((sum, s) => sum + displayWidth(s.text), 0)
}

interface LineProps {
  segments: Segments
  width: number
  /** Fill the remaining width with this background. */
  bg?: ThemeToken
  fg?: ThemeToken
}

/** A single, non-wrapping line of styled text clipped to `width`. */
export function Line({ segments, width, bg, fg = "foreground" }: LineProps) {
  const { colors } = useTheme()
  const clipped = clipSegments(segments, width)
  const pad = Math.max(0, width - segmentsWidth(clipped))
  return (
    <text height={1} wrapMode="none" fg={colors[fg]} bg={bg ? colors[bg] : undefined}>
      {clipped.map((seg, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
          key={i}
          fg={seg.fg ? colors[seg.fg] : undefined}
          bg={seg.bg ? colors[seg.bg] : bg ? colors[bg] : undefined}
          attributes={(seg.bold ? TextAttributes.BOLD : 0) | (seg.dim ? TextAttributes.DIM : 0)}
        >
          {seg.text}
        </span>
      ))}
      {pad > 0 ? <span bg={bg ? colors[bg] : undefined}>{" ".repeat(pad)}</span> : null}
    </text>
  )
}
