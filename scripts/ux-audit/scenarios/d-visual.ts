/** Audit D — visual design: information priority, color/no-color parity, tables, trees, diffs, themes, chrome. */
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "D — Visual Design"

/** Order matches `BUILTIN_THEMES` in src/themes/builtin.ts (the theme picker's own list order). */
const THEMES: { id: string; name: string; appearance: "dark" | "light" }[] = [
  { id: "tokyo-night", name: "Tokyo Night", appearance: "dark" },
  { id: "catppuccin-mocha", name: "Catppuccin Mocha", appearance: "dark" },
  { id: "catppuccin-latte", name: "Catppuccin Latte", appearance: "light" },
  { id: "dracula", name: "Dracula", appearance: "dark" },
  { id: "nord", name: "Nord", appearance: "dark" },
  { id: "gruvbox", name: "Gruvbox Dark", appearance: "dark" },
  { id: "gruvbox-light", name: "Gruvbox Light", appearance: "light" },
  { id: "one-dark", name: "One Dark", appearance: "dark" },
  { id: "github-dark", name: "GitHub Dark", appearance: "dark" },
  { id: "github-light", name: "GitHub Light", appearance: "light" },
  { id: "kanagawa", name: "Kanagawa Wave", appearance: "dark" },
  { id: "kanagawa-lotus", name: "Kanagawa Lotus", appearance: "light" },
  { id: "rose-pine", name: "Rosé Pine", appearance: "dark" },
  { id: "rose-pine-dawn", name: "Rosé Pine Dawn", appearance: "light" },
  { id: "solarized-dark", name: "Solarized Dark", appearance: "dark" },
  { id: "solarized-light", name: "Solarized Light", appearance: "light" },
]

const scenarios: Scenario[] = [
  {
    id: "d1",
    audit: AUDIT,
    title: "Information priority on the application list at default size",
    run: async (env) => {
      const s = await startSession({
        id: "d1",
        audit: AUDIT,
        title: "Information priority on the application list at default size",
        goal: "See which columns survive at common terminal widths, and whether unhealthy apps catch the eye.",
        ...env,
      })
      await s.begin("1/128")
      await s.shot("d1-default-list", "Default 120x40 application list: column order and widths")
      s.note(
        "Default sort is by name (ascending); unhealthy/out-of-sync apps are not grouped or highlighted.",
      )
      await s.resize(90, 40, "medium width")
      await s.shot("d1-width-90", "Columns remaining at 90 columns wide")
      await s.resize(70, 40, "narrow / compact mode (<80w)")
      await s.shot("d1-width-70", "Columns remaining at 70 columns wide (compact)")
      await s.resize(55, 40, "very narrow")
      await s.shot("d1-width-55", "Columns remaining at 55 columns wide")
      await s.resize(120, 40, "back to default")
      await s.pressSeq(["f", "f", "f", "f"], "cycle quick filter to Not Healthy")
      await s.shot("d1-not-healthy", "Quick filter: Not Healthy — only unhealthy apps listed")
      await s.press("f", undefined, "cycle to Sync Failed")
      await s.shot("d1-sync-failed", "Quick filter: Sync Failed")
      return s.finish()
    },
  },
  {
    id: "d2",
    audit: AUDIT,
    title: "Status identification with color stripped: unicode, ascii and no-icon modes",
    run: async (env) => {
      const unicode = await startSession({
        id: "d2-unicode",
        audit: AUDIT,
        title: "Status identification — unicode icons (raw text frame, no color channel)",
        goal: "Confirm every health/sync/operation state still reads as distinct text+icon.",
        ...env,
      })
      await unicode.begin("1/128")
      await unicode.pressSeq(["f", "f", "f", "f"], "Not Healthy preset")
      await unicode.shot("d2-unicode-not-healthy", "Unicode icons: Not Healthy preset")
      await unicode.press("f", undefined, "Sync Failed preset")
      await unicode.shot("d2-unicode-sync-failed", "Unicode icons: Sync Failed preset")
      const unicodeResult = await unicode.finish()

      const ascii = await startSession({
        id: "d2-ascii",
        audit: AUDIT,
        title: "Status identification — ASCII icon set (ui.ascii: true)",
        goal: "Confirm ASCII glyphs don't collapse distinct states into the same marker.",
        config: { ui: { ascii: true } },
        ...env,
      })
      await ascii.begin("1/128")
      await ascii.pressSeq(["f", "f", "f", "f"], "Not Healthy preset")
      await ascii.shot("d2-ascii-not-healthy", "ASCII icons: Not Healthy preset")
      await ascii.press("f", undefined, "Sync Failed preset")
      await ascii.shot("d2-ascii-sync-failed", "ASCII icons: Sync Failed preset")
      const asciiResult = await ascii.finish()

      const noIcon = await startSession({
        id: "d2-noicon",
        audit: AUDIT,
        title: "Status identification — icons disabled (ui.icons: false)",
        goal: "Confirm text labels alone (no glyph, no color) still identify every state.",
        config: { ui: { icons: false } },
        ...env,
      })
      await noIcon.begin("1/128")
      await noIcon.pressSeq(["f", "f", "f", "f"], "Not Healthy preset")
      await noIcon.shot("d2-noicon-not-healthy", "Icons off: Not Healthy preset")
      await noIcon.press("f", undefined, "Sync Failed preset")
      await noIcon.shot("d2-noicon-sync-failed", "Icons off: Sync Failed preset")
      await noIcon.press("f", undefined, "back to All")
      await noIcon.resize(70, 40, "narrow + icons off: compact dashboard abbreviations")
      await noIcon.shot(
        "d2-noicon-compact-dashboard",
        "Icons off at 70 columns: dashboard health/sync labels",
      )
      const noIconResult = await noIcon.finish()

      return {
        ...noIconResult,
        id: "d2",
        title: "Status identification with color stripped: unicode, ascii and no-icon modes",
        shots: [...unicodeResult.shots, ...asciiResult.shots, ...noIconResult.shots],
        findings: [...unicodeResult.findings, ...asciiResult.findings, ...noIconResult.findings],
      }
    },
  },
  {
    id: "d3",
    audit: AUDIT,
    title: "Table readability: alignment, header, cursor row, zebra, long names",
    run: async (env) => {
      const s = await startSession({
        id: "d3",
        audit: AUDIT,
        title: "Table readability: alignment, header, cursor row, zebra, long names",
        goal: "See how the table handles a long application name and whether the cursor row stays legible.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("long")
      await s.press("RETURN", undefined, "filter to the layout-testing long-name apps")
      await s.shot("d3-long-name-120", "Long app/namespace name at 120 columns")
      await s.resize(220, 40, "very wide terminal")
      await s.shot("d3-long-name-wide", "Same row at 220 columns — does the name column still truncate?")
      await s.resize(120, 40, "back to default")
      await s.pressSeq(["j", "j"], "move cursor down two rows")
      await s.shot("d3-cursor-row", "Cursor marker and row highlight two rows down")
      return s.finish()
    },
  },
  {
    id: "d4",
    audit: AUDIT,
    title: "Resource tree legibility: indentation, connectors, depth, unhealthy leaf",
    run: async (env) => {
      const s = await startSession({
        id: "d4",
        audit: AUDIT,
        title: "Resource tree legibility: indentation, connectors, depth, unhealthy leaf",
        goal: "Open a resource tree and see whether a degraded Pod stands out at depth 2.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("long")
      await s.press("RETURN", undefined, "filter to the layout-testing app")
      await s.press("RETURN", undefined, "open the app")
      await s.waitFor("Destination")
      await s.press("2", undefined, "Resources tab")
      await s.waitFor("Deployment/very-long")
      await s.shot(
        "d4-resource-tree",
        "Resource tree: Deployment → ReplicaSet → Pods, two levels pre-expanded",
      )
      return s.finish()
    },
  },
  {
    id: "d5",
    audit: AUDIT,
    title: "Diff coloring: are +/- markers present in the raw text, not just color?",
    run: async (env) => {
      const s = await startSession({
        id: "d5",
        audit: AUDIT,
        title: "Diff coloring: are +/- markers present in the raw text, not just color?",
        goal: "Confirm added/removed diff lines carry a text marker as well as color.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("long")
      await s.press("RETURN", undefined, "filter to the layout-testing app")
      await s.press("RETURN", undefined, "open the app")
      await s.waitFor("Destination")
      await s.press("3", undefined, "Diff tab")
      await s.waitFor("Modified")
      await s.shot("d5-diff", "Diff tab: Service/ConfigMap changes with +/- text markers")
      return s.finish()
    },
  },
  {
    id: "d6",
    audit: AUDIT,
    title: "Selection vs. focus: cursor row, checked rows, and neither, together",
    run: async (env) => {
      const s = await startSession({
        id: "d6",
        audit: AUDIT,
        title: "Selection vs. focus: cursor row, checked rows, and neither, together",
        goal: "Multi-select two rows, move the cursor onto one of them, and see if all three states read apart.",
        ...env,
      })
      await s.begin("1/128")
      await s.pressSeq(["j", "j"], "cursor to row 2")
      await s.press("x", undefined, "select row 2 (cursor moves off it after)")
      await s.pressSeq(["j", "j"], "cursor to row 4")
      await s.press("x", undefined, "select row 4 too (toggling select auto-advances the cursor off it)")
      await s.shot(
        "d6-cursor-vs-selection",
        "Two selected rows (✓, cursor already advanced off both), one cursor row, rest neither.",
      )
      await s.press("k", undefined, "move the cursor back onto the row just selected")
      await s.shot("d6-cursor-on-selected-row", "Cursor and checkbox combined on the same row")
      return s.finish()
    },
  },
  {
    id: "d7",
    audit: AUDIT,
    title: "Loading, empty and error presentation",
    run: async (env) => {
      const loading = await startSession({
        id: "d7-loading",
        audit: AUDIT,
        title: "Loading state before demo data settles",
        goal: "Catch the frame shown while applications are still loading.",
        registry: { mockLatencyMs: 300 },
        ...env,
      })
      await loading.begin()
      await loading.shot("d7-loading", "Applications screen before the 300ms mock latency resolves")
      const loadingResult = await loading.finish()

      const empty = await startSession({
        id: "d7-empty-filter",
        audit: AUDIT,
        title: "Filter that matches nothing",
        goal: "See whether the empty state explains why, and how to undo it.",
        ...env,
      })
      await empty.begin("1/128")
      await empty.press("/")
      await empty.type("zzznomatch")
      await empty.press("RETURN", undefined, "commit a filter with no matches")
      await empty.shot("d7-empty-filter", "Filtered list with zero matches")
      const emptyResult = await empty.finish()

      const error = await startSession({
        id: "d7-auth-error",
        audit: AUDIT,
        title: "Authentication failure on every request",
        goal: "See how a context-wide failure is presented on first load.",
        context: "demo-auth-error",
        ...env,
      })
      await error.begin("Authentication error")
      await error.shot("d7-auth-error", "demo-auth-error: every request returns 401")
      const errorResult = await error.finish()

      return {
        ...errorResult,
        id: "d7",
        title: "Loading, empty and error presentation",
        shots: [...loadingResult.shots, ...emptyResult.shots, ...errorResult.shots],
        findings: [...loadingResult.findings, ...emptyResult.findings, ...errorResult.findings],
      }
    },
  },
  {
    id: "d8",
    audit: AUDIT,
    title: "Truncation: longest names, revisions, repo URLs, and whether truncated values are recoverable",
    run: async (env) => {
      const s = await startSession({
        id: "d8",
        audit: AUDIT,
        title: "Truncation: longest names, revisions, repo URLs, recoverability",
        goal: "Find where the longest strings get cut, and whether the full value is visible anywhere else.",
        ...env,
      })
      await s.begin("1/128")
      await s.press("/")
      await s.type("long")
      await s.press("RETURN", undefined, "filter to the layout-testing app")
      await s.shot("d8-table-truncation", "Table at 120 columns: name/namespace columns truncated")
      await s.resize(220, 40, "very wide terminal")
      await s.shot("d8-table-truncation-wide", "Same table at 220 columns — is the clamp still in effect?")
      await s.resize(120, 40, "back to default")
      await s.press("RETURN", undefined, "open the app")
      await s.waitFor("Destination")
      await s.shot("d8-overview-full", "Overview tab: full name, full revision, full repo URL")
      await s.press("7", undefined, "History tab")
      await s.waitFor("Deployed")
      await s.shot("d8-history-shortrev", "History tab: revision shown short here too")
      return s.finish()
    },
  },
  ...THEMES.map(
    (theme): Scenario => ({
      id: `d9-${theme.id}`,
      audit: AUDIT,
      title: `Theme contrast sample: ${theme.name} (${theme.appearance})`,
      run: async (env) => {
        const s = await startSession({
          id: `d9-${theme.id}`,
          audit: AUDIT,
          title: `Theme contrast sample: ${theme.name} (${theme.appearance})`,
          goal: "Render the same application list in this theme for a side-by-side contrast comparison.",
          theme: theme.id,
          ...env,
        })
        await s.begin("1/128")
        await s.shot(`d9-${theme.id}-list`, `${theme.name} (${theme.appearance}): application list`)
        return s.finish()
      },
    }),
  ),
  {
    id: "d10",
    audit: AUDIT,
    title: "Header and footer: chrome payoff, footer hint changes, context badges",
    run: async (env) => {
      const s = await startSession({
        id: "d10",
        audit: AUDIT,
        title: "Header and footer: chrome payoff, footer hint changes, context badges",
        goal: "Confirm the production/read-only badges are unmistakable and the footer hints change per screen.",
        context: "demo-prod",
        ...env,
      })
      await s.begin("420 apps")
      await s.shot(
        "d10-header-prod-list",
        "demo-prod (production + read-only): header badges, list footer hints",
      )
      await s.press("RETURN", undefined, "open an app")
      await s.waitFor("Destination")
      await s.shot("d10-header-prod-detail", "Same context on the detail screen: footer hints change")
      await s.press("ESCAPE", undefined, "back to list")
      await s.waitFor("420 apps")
      await s.resize(60, 40, "narrow terminal: footer hint clipping")
      await s.shot("d10-footer-narrow", "Footer hints at 60 columns — which ones survive the clip")
      return s.finish()
    },
  },
]

export default scenarios
