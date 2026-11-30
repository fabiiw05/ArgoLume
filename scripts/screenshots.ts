/**
 * Generates the static SVG screenshots used in README.md by driving the app
 * in `--demo` mode through the same `testRender`-based harness as the UI
 * test suite, then rendering each captured frame with `frameToSvg`.
 *
 * Deterministic by construction:
 *  - `generateApplications` (src/mock/generator.ts) already derives every
 *    timestamp from a fixed reference instant, not `Date.now()`, whenever no
 *    `now` override is given — which is how the demo context is created.
 *  - The app's own "now" (used for "3d ago" style relative ages, and for a
 *    couple of `new Date()` calls in the mock log/data source) comes from
 *    the real clock. `installFixedClock` below pins both `Date.now()` and
 *    bare `new Date()` to that same reference instant for the lifetime of
 *    this process, so every run renders identical text.
 *  - Fixed terminal size and a fixed demo seed (the harness default) make
 *    every other piece of on-screen content stable across runs too.
 */
import { mkdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { frameToSvg } from "./screenshots-svg.ts"

/** Matches `generateApplications`'s own default reference instant (src/mock/generator.ts). */
const FIXED_NOW = Date.UTC(2026, 10, 27, 9, 0, 0)

/** Pins `Date.now()` and argument-less `new Date()` so on-screen relative ages never drift. */
function installFixedClock() {
  class FixedDate extends Date {
    constructor(...args: ConstructorParameters<typeof Date>) {
      if (args.length === 0) super(FIXED_NOW)
      // biome-ignore lint/suspicious/noExplicitAny: forwarding Date's own overloaded constructor
      else super(...(args as any[]))
    }
    static override now(): number {
      return FIXED_NOW
    }
  }
  globalThis.Date = FixedDate as unknown as typeof Date
}

installFixedClock()

// Imported after installFixedClock() so every module that reads the clock at
// render time (not just at import time) sees the fixed instant; test-render
// and the app itself only touch Date lazily, inside renders and effects.
const { renderApp } = await import("../tests/helpers/render-app.tsx")
const { BUILTIN_THEMES, DEFAULT_THEME_ID } = await import("../src/themes/builtin.ts")

const WIDTH = 136
const HEIGHT = 34
/**
 * tokyo-night is the app's default theme (`DEFAULT_THEME_ID`), so the
 * screenshots match what a reader gets from `bun run demo` out of the box.
 * The SVG canvas is filled edge-to-edge with the theme's own background
 * (see `frameToSvg`'s `backgroundColor`), so the images look the same
 * regardless of GitHub's light or dark page background — there is no
 * transparent margin for the page behind to show through.
 */
const THEME_ID = DEFAULT_THEME_ID
const theme = BUILTIN_THEMES.find((t) => t.id === THEME_ID)
if (!theme) throw new Error(`Unknown theme "${THEME_ID}"`)

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "docs", "images")

type App = Awaited<ReturnType<typeof renderApp>>

interface Scenario {
  file: string
  description: string
  run: (app: App) => Promise<void>
}

const scenarios: Scenario[] = [
  {
    file: "applications.svg",
    description:
      "Application list: health, sync, project, destination, revision columns and the preview panel",
    run: async (app) => {
      await app.waitForText("1/128")
    },
  },
  {
    file: "application-detail.svg",
    description: "Application detail: Overview tab (status, destination, sources, sync policy)",
    run: async (app) => {
      await app.waitForText("1/128")
      await app.press("RETURN")
      await app.waitForText("Destination")
    },
  },
  {
    file: "resource-tree.svg",
    description: "Application detail: Resources tab (the live resource tree)",
    run: async (app) => {
      await app.waitForText("1/128")
      await app.press("RETURN")
      await app.waitForText("Destination")
      await app.press("2")
      await app.waitForText("Deployment/alloy")
    },
  },
  {
    file: "diff.svg",
    description: "Application detail: Diff tab (desired vs. live manifest)",
    run: async (app) => {
      await app.waitForText("1/128")
      await app.press("RETURN")
      await app.waitForText("Destination")
      await app.press("3")
      await app.waitForText("Modified")
    },
  },
  {
    file: "sync-dialog.svg",
    description: "Sync confirmation dialog over the application list",
    run: async (app) => {
      await app.waitForText("1/128")
      await app.press("s")
      await app.waitForText("Confirm Sync")
    },
  },
  {
    file: "command-palette.svg",
    description: "Command palette (Ctrl+K): fuzzy search over every available action",
    run: async (app) => {
      await app.waitForText("1/128")
      await app.press("k", { ctrl: true })
      await app.waitForText("Command Palette")
    },
  },
  {
    file: "applicationsets.svg",
    description: "ApplicationSets screen: generators and the applications each one owns",
    run: async (app) => {
      await app.waitForText("1/128")
      await app.press("v")
      await app.press("j")
      await app.press("RETURN")
      await app.waitForText("ApplicationSets")
    },
  },
]

async function main() {
  await mkdir(outDir, { recursive: true })
  const results: { file: string; bytes: number }[] = []

  for (const scenario of scenarios) {
    const app = await renderApp({ width: WIDTH, height: HEIGHT })
    try {
      await scenario.run(app)
      const frame = app.setup.captureSpans()
      const svg = frameToSvg(frame, { backgroundColor: theme.colors.background, title: scenario.description })
      const path = join(outDir, scenario.file)
      await writeFile(path, svg, "utf8")
      results.push({ file: scenario.file, bytes: Buffer.byteLength(svg, "utf8") })
      console.log(`wrote ${path} (${svg.length} bytes) — ${scenario.description}`)
    } finally {
      await app.destroy()
    }
  }

  console.log(`\n${results.length} screenshot(s) written to ${outDir}`)
}

await main()
