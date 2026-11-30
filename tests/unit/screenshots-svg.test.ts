import { describe, expect, test } from "bun:test"
import { TextAttributes } from "@opentui/core"
import { escapeXml, frameToSvg, type SvgColor, type SvgFrame } from "../../scripts/screenshots-svg.ts"

function color(r: number, g: number, b: number, a = 255): SvgColor {
  return { toInts: () => [r, g, b, a] }
}

function frame(lines: SvgFrame["lines"], cols: number): SvgFrame {
  return { cols, rows: lines.length, lines }
}

/** Parses markup with Bun's HTML parser and returns the tag names it visits, in order. */
async function parsedTags(markup: string): Promise<string[]> {
  const tags: string[] = []
  const rewriter = new HTMLRewriter().on("*", {
    element(el) {
      tags.push(el.tagName)
    },
  })
  await rewriter.transform(new Response(markup)).text()
  return tags
}

/** Parses markup and returns the attributes the parser found on its first `tag` element. */
async function parsedAttributes(markup: string, tag: string): Promise<Record<string, string>> {
  const attrs: Record<string, string> = {}
  const rewriter = new HTMLRewriter().on(tag, {
    element(el) {
      for (const [key, value] of el.attributes) attrs[key] = value
    },
  })
  await rewriter.transform(new Response(markup)).text()
  return attrs
}

describe("frameToSvg", () => {
  test("sizes the canvas from cols/rows and the configured cell size", () => {
    const svg = frameToSvg(frame([{ spans: [] }, { spans: [] }], 10), { cellWidth: 8, cellHeight: 16 })
    expect(svg).toContain('width="80"')
    expect(svg).toContain('height="32"')
    expect(svg).toContain('viewBox="0 0 80 32"')
  })

  test("renders span foreground color with a per-character x list, skipping whitespace-only text", () => {
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [{ text: "Hi", fg: color(122, 162, 247), bg: color(0, 0, 0, 0), attributes: 0, width: 2 }],
          },
        ],
        2,
      ),
    )
    expect(svg).toContain('x="0 9"')
    expect(svg).toContain(">Hi</text>")
    expect(svg).toContain("rgb(122,162,247)")
  })

  test("draws a background rect only for spans with an opaque background", () => {
    const opaque = frameToSvg(
      frame(
        [{ spans: [{ text: " ", fg: color(0, 0, 0, 0), bg: color(26, 27, 38), attributes: 0, width: 1 }] }],
        1,
      ),
    )
    expect(opaque).toContain("rgb(26,27,38)")
    expect((opaque.match(/<rect/g) ?? []).length).toBe(2) // canvas backdrop + the span's own rect

    const transparent = frameToSvg(
      frame(
        [{ spans: [{ text: " ", fg: color(0, 0, 0, 0), bg: color(0, 0, 0, 0), attributes: 0, width: 1 }] }],
        1,
      ),
    )
    expect((transparent.match(/<rect/g) ?? []).length).toBe(1) // canvas backdrop only
  })

  test("bold gets font-weight, dim gets reduced opacity, both can combine", () => {
    const span = (attributes: number) =>
      frame(
        [{ spans: [{ text: "x", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes, width: 1 }] }],
        1,
      )

    expect(frameToSvg(span(TextAttributes.BOLD))).toContain('font-weight="700"')
    expect(frameToSvg(span(TextAttributes.DIM))).toContain("fill-opacity=")
    const both = frameToSvg(span(TextAttributes.BOLD | TextAttributes.DIM))
    expect(both).toContain('font-weight="700"')
    expect(both).toContain("fill-opacity=")
    expect(frameToSvg(span(0))).not.toContain("font-weight")
  })

  test("positions a span by its own cell width, not text.length", () => {
    // A two-column-wide single-character glyph (e.g. CJK/emoji) followed by an ASCII span.
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              { text: "世", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes: 0, width: 2 },
              { text: "Hi", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes: 0, width: 2 },
            ],
          },
        ],
        4,
      ),
      { cellWidth: 10 },
    )
    // The wide glyph occupies 2 cells (20px), so "Hi" starts at x=20, not x=10 (text.length === 1).
    expect(svg).toContain('x="0" y="9"')
    expect(svg).toContain(">世<")
    expect(svg).toContain('x="20 30"')
    expect(svg).toContain(">Hi<")
  })

  test("a multi-character span advances each glyph by its own measured width, left to right", () => {
    // e.g. a status icon immediately followed by a label, as in "✔ Healthy": the icon and the
    // space before "Healthy" both still occupy their own cell even though neither is emitted
    // on its own — the space because it is whitespace, the icon because its glyph is included
    // in "Healthy"'s shared <text> rather than getting a separate element.
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              {
                text: "✔ Healthy",
                fg: color(158, 206, 106),
                bg: color(0, 0, 0, 0),
                attributes: 0,
                width: 9,
              },
            ],
          },
        ],
        9,
      ),
    )
    expect(svg).toContain('x="0 18 27 36 45 54 63 72"')
    expect(svg).toContain(">✔Healthy<")
  })

  test("escapes XML metacharacters so untrusted span text cannot inject markup", () => {
    expect(escapeXml(`<script>&"'`)).toBe("&lt;script&gt;&amp;&quot;&apos;")

    const malicious = "<svg onload=alert(1)>&\"' tag</tag>"
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              { text: malicious, fg: color(255, 0, 0), bg: color(0, 0, 0, 0), attributes: 0, width: 30 },
            ],
          },
        ],
        30,
      ),
    )
    expect(svg).not.toContain("<script>")
    expect(svg).not.toContain("<tag>")
    // Spaces in the source carry no ink and are never emitted (see the whitespace tests below),
    // so the surviving, escaped content is the malicious string with its two spaces removed.
    expect(svg).toContain(escapeXml(malicious.replace(/\s+/g, "")))
  })

  test("a span's x position accounts for every preceding span's width, including skipped whitespace-only ones", () => {
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              {
                text: "observability",
                fg: color(187, 154, 247),
                bg: color(0, 0, 0, 0),
                attributes: 0,
                width: 13,
              },
              { text: "   ", fg: color(0, 0, 0, 0), bg: color(0, 0, 0, 0), attributes: 0, width: 3 },
              { text: "alloy", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes: 0, width: 5 },
            ],
          },
        ],
        21,
      ),
      { cellWidth: 9 },
    )
    // 13 + 3 (the whitespace span, which emits no <text> of its own) = 16 cells before "alloy",
    // i.e. x = 144, 153, 162, 171, 180 for its five letters.
    expect(svg).toContain('x="144 153 162 171 180"')
    expect(svg).not.toContain('x="117') // where "alloy" would start if the gap span were skipped entirely
  })

  test("a full-width line of spans has its last glyph's right edge exactly at cols * cellWidth", () => {
    const cols = 10
    const cellWidth = 12
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              { text: "foo", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes: 0, width: 3 },
              // A mid-line whitespace-only gap with its own opaque background: skipped for
              // <text> (nothing to draw) but must still occupy its cells and advance the cursor.
              { text: " ", fg: color(0, 0, 0, 0), bg: color(0, 0, 0, 255), attributes: 0, width: 1 },
              { text: "bar", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes: 0, width: 3 },
              { text: "baz", fg: color(255, 255, 255), bg: color(0, 0, 0, 0), attributes: 0, width: 3 },
            ],
          },
        ],
        cols,
      ),
      { cellWidth },
    )
    const texts = [...svg.matchAll(/<text x="([\d ]+)"/g)]
    const lastXList = texts.at(-1)?.[1]?.split(" ").map(Number) ?? []
    const lastX = lastXList.at(-1) ?? -1
    // "baz" is all narrow ASCII, so its last glyph is exactly one cell wide.
    expect(lastX + cellWidth).toBe(cols * cellWidth) // would drift left if the gap span were mismeasured
    expect(svg).toContain('<rect x="36" y="0" width="12" height="18" fill="rgb(0,0,0)"/>')
  })

  test("a whitespace-only span with an opaque background still produces its own rect", () => {
    const svg = frameToSvg(
      frame(
        [{ spans: [{ text: "   ", fg: color(0, 0, 0, 0), bg: color(40, 52, 87), attributes: 0, width: 3 }] }],
        3,
      ),
    )
    expect(svg).toContain('<rect x="0" y="0" width="27" height="18" fill="rgb(40,52,87)"/>')
    expect(svg).not.toContain("<text") // nothing to draw: the content is pure whitespace
  })

  test("no <text> carries leading or trailing whitespace, and textLength/lengthAdjust are never used", () => {
    // Regression: these exact values (a label padded with leading/trailing spaces, and a
    // hyphenated value) are what shipped broken — `textLength`+`lengthAdjust="spacingAndGlyphs"`
    // stretched the *visible glyphs* to fill a box measured including those spaces, and engines
    // disagree on whether a trailing space has an advance width to stretch (WebKit: no, librsvg:
    // yes), so the same markup rendered fine in one engine and visibly stretched ("N a m e") in
    // another. The fix removes measurement entirely, so this is checked structurally, not visually.
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              {
                text: "  Name           ",
                fg: color(192, 202, 245),
                bg: color(0, 0, 0, 0),
                attributes: 0,
                width: 18,
              },
              {
                text: "   dev-west-2   ",
                fg: color(255, 255, 255),
                bg: color(0, 0, 0, 0),
                attributes: 0,
                width: 17,
              },
            ],
          },
        ],
        35,
      ),
    )
    expect(svg).not.toMatch(/textLength/)
    expect(svg).not.toMatch(/lengthAdjust/)
    const bodies = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1] ?? "")
    expect(bodies).toEqual(["Name", "dev-west-2"])
    for (const body of bodies) expect(body).toBe(body.trim())
  })

  test("a double-quoted font-family value does not corrupt the surrounding XML attributes", async () => {
    // Regression: the default font stack is a double-quoted CSS font list
    // ('"JetBrains Mono",monospace'), and embedding that inside a
    // double-quoted XML attribute breaks parsing long before any span text
    // does. A parser that mishandles it does not fail loudly — it silently
    // fragments the attribute and drops the rest, which this catches by
    // checking the exact parsed value rather than just tag presence.
    const svg = frameToSvg(frame([], 1))
    const attrs = await parsedAttributes(svg, "svg")
    expect(attrs["font-family"]).toContain("JetBrains Mono")
    expect(attrs.width).toBe("9")
    expect(attrs.height).toBe("0")
  })

  test("an empty frame still produces a valid, parseable SVG with just the backdrop and a title", async () => {
    const svg = frameToSvg(frame([], 0))
    expect(svg).toContain('width="0"')
    expect(await parsedTags(svg)).toEqual(["svg", "title", "rect"])
  })

  test("always includes an accessible, XML-escaped <title>", async () => {
    expect(frameToSvg(frame([], 1))).toContain("<title>ArgoLume screenshot</title>")
    const svg = frameToSvg(frame([], 1), { title: `Sync <dialog> & "options"` })
    expect(svg).toContain("<title>Sync &lt;dialog&gt; &amp; &quot;options&quot;</title>")
  })

  test("output parses as well-formed markup with the expected element structure", async () => {
    const svg = frameToSvg(
      frame(
        [
          {
            spans: [
              { text: "Hi", fg: color(255, 255, 255), bg: color(0, 0, 0, 255), attributes: 0, width: 2 },
              { text: "<&>", fg: color(255, 0, 0), bg: color(0, 0, 0, 0), attributes: 0, width: 3 },
            ],
          },
        ],
        5,
      ),
    )
    expect(await parsedTags(svg)).toEqual(["svg", "title", "rect", "rect", "text", "text"])
  })
})
