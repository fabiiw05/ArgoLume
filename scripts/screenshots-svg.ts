import { TextAttributes } from "@opentui/core"
import { displayWidth } from "../src/utils/text.ts"

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

function isWhitespace(grapheme: string): boolean {
  return /^\s+$/.test(grapheme)
}

/** Anything exposing the same 0-255 `[r, g, b, a]` accessor as OpenTUI's `RGBA`. */
export interface SvgColor {
  toInts(): readonly [number, number, number, number]
}

export interface SvgSpan {
  text: string
  fg: SvgColor
  bg: SvgColor
  /** Bitmask from `@opentui/core`'s `TextAttributes`. */
  attributes: number
  /** Terminal cell width of `text` (wide characters count as 2); authoritative over `text.length`. */
  width: number
}

export interface SvgLine {
  spans: SvgSpan[]
}

/** Structural subset of OpenTUI's `CapturedFrame` — enough to render, nothing renderer-specific. */
export interface SvgFrame {
  cols: number
  rows: number
  lines: SvgLine[]
}

export interface FrameToSvgOptions {
  /** Pixel width of one terminal cell. */
  cellWidth?: number
  /** Pixel height of one terminal cell. */
  cellHeight?: number
  fontSize?: number
  fontFamily?: string
  /** Base canvas fill, used where a span has no opaque background of its own. */
  backgroundColor?: string
  /** Accessible `<title>` (also keeps linters that require one, e.g. Biome's `noSvgWithoutTitle`, happy). */
  title?: string
}

const DEFAULT_CELL_WIDTH = 9
const DEFAULT_CELL_HEIGHT = 18
const DEFAULT_FONT_SIZE = 15
const DEFAULT_FONT_FAMILY =
  '"JetBrains Mono","Cascadia Code","SF Mono",Menlo,Consolas,"DejaVu Sans Mono",monospace'
const DEFAULT_BACKGROUND = "#000000"
const DEFAULT_TITLE = "ArgoLume screenshot"
/** Dim text is rendered at reduced opacity; terminals have no separate "dim" color channel. */
const DIM_OPACITY = 0.65

const XML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
}

export function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => XML_ESCAPES[c] as string)
}

function toCss(color: SvgColor): string {
  const [r, g, b, a] = color.toInts()
  if (a <= 0) return "none"
  if (a >= 255) return `rgb(${r},${g},${b})`
  return `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`
}

function isOpaque(color: SvgColor): boolean {
  return color.toInts()[3] > 0
}

/** Renders a captured OpenTUI frame (a grid of styled spans) to a static SVG string. */
export function frameToSvg(frame: SvgFrame, options: FrameToSvgOptions = {}): string {
  const cellWidth = options.cellWidth ?? DEFAULT_CELL_WIDTH
  const cellHeight = options.cellHeight ?? DEFAULT_CELL_HEIGHT
  const fontSize = options.fontSize ?? DEFAULT_FONT_SIZE
  const fontFamily = options.fontFamily ?? DEFAULT_FONT_FAMILY
  const backgroundColor = options.backgroundColor ?? DEFAULT_BACKGROUND
  const title = options.title ?? DEFAULT_TITLE
  const width = frame.cols * cellWidth
  const height = frame.rows * cellHeight

  const rects: string[] = []
  const texts: string[] = []

  frame.lines.forEach((line, row) => {
    let col = 0
    const y = row * cellHeight
    for (const span of line.spans) {
      const spanWidthPx = span.width * cellWidth
      const x = col * cellWidth
      if (isOpaque(span.bg)) {
        rects.push(
          `<rect x="${x}" y="${y}" width="${spanWidthPx}" height="${cellHeight}" fill="${toCss(span.bg)}"/>`,
        )
      }
      if (span.width > 0 && isOpaque(span.fg)) {
        // No textLength/lengthAdjust: those measure and stretch at render time, and renderers
        // disagree about whether a trailing space has an advance width to stretch (WebKit: no,
        // librsvg: yes) — the same markup then looks right in one engine and wrong in another.
        // Pinning every visible glyph to its own cell with a per-character `x` list sidesteps
        // measurement entirely: nothing is font- or engine-dependent, so nothing can drift.
        // Whitespace has no ink, so it is simply never emitted — not even as a blank glyph at its
        // own x — which also means no space is ever left for a renderer's own whitespace handling
        // to collapse or trim.
        let localCol = 0
        const xs: number[] = []
        let content = ""
        for (const { segment } of graphemes.segment(span.text)) {
          const w = displayWidth(segment)
          if (!isWhitespace(segment) && w > 0) {
            xs.push((col + localCol) * cellWidth)
            content += escapeXml(segment)
          }
          localCol += w
        }
        if (xs.length > 0) {
          const attrs = span.attributes & 0xff
          const bold = (attrs & TextAttributes.BOLD) !== 0
          const dim = (attrs & TextAttributes.DIM) !== 0
          const weight = bold ? ' font-weight="700"' : ""
          const opacity = dim ? ` fill-opacity="${DIM_OPACITY}"` : ""
          texts.push(
            `<text x="${xs.join(" ")}" y="${y + cellHeight / 2}" dominant-baseline="central" ` +
              `fill="${toCss(span.fg)}"${weight}${opacity}>${content}</text>`,
          )
        }
      }
      col += span.width
    }
  })

  // fontFamily is a double-quoted CSS font list (e.g. `"JetBrains Mono",monospace`), so this
  // attribute alone is single-quoted — mixing the two would break the XML, not just the CSS.
  // No xml:space="preserve" needed: no <text> ever contains a space character to begin with
  // (see above), so there is nothing for a renderer's whitespace handling to collapse or trim.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" font-family='${fontFamily}' font-size="${fontSize}">` +
    `<title>${escapeXml(title)}</title>` +
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${backgroundColor}"/>` +
    rects.join("") +
    texts.join("") +
    `</svg>`
  )
}
