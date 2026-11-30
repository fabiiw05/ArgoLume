import { TextAttributes } from "@opentui/core"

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
      if (span.width > 0 && span.text.trim().length > 0 && isOpaque(span.fg)) {
        const attrs = span.attributes & 0xff
        const bold = (attrs & TextAttributes.BOLD) !== 0
        const dim = (attrs & TextAttributes.DIM) !== 0
        const weight = bold ? ' font-weight="700"' : ""
        const opacity = dim ? ` fill-opacity="${DIM_OPACITY}"` : ""
        texts.push(
          `<text x="${x}" y="${y + cellHeight / 2}" textLength="${spanWidthPx}" ` +
            `lengthAdjust="spacingAndGlyphs" dominant-baseline="central" fill="${toCss(span.fg)}"` +
            `${weight}${opacity}>${escapeXml(span.text)}</text>`,
        )
      }
      col += span.width
    }
  })

  // fontFamily is a double-quoted CSS font list (e.g. `"JetBrains Mono",monospace`), so this
  // attribute alone is single-quoted — mixing the two would break the XML, not just the CSS.
  //
  // xml:space="preserve" is load-bearing: terminal cells are significant everywhere, but SVG's
  // default whitespace handling collapses runs of spaces and trims them at the start/end of each
  // <text>. Column separators are often exactly that — a leading or trailing space inside an
  // otherwise-ordinary span (e.g. a "namespace" cell rendered as " alloy") — so without this
  // attribute those spaces silently vanish and adjacent columns visually glue together, even
  // though every span's x position (computed from the full, unfiltered span sequence below) is
  // already correct.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
    `viewBox="0 0 ${width} ${height}" font-family='${fontFamily}' font-size="${fontSize}" ` +
    `xml:space="preserve">` +
    `<title>${escapeXml(title)}</title>` +
    `<rect x="0" y="0" width="${width}" height="${height}" fill="${backgroundColor}"/>` +
    rects.join("") +
    texts.join("") +
    `</svg>`
  )
}
