/** Audit F — terminal compatibility: size sweep, breakpoints, dialogs, wide chars. */
import { startSession } from "../driver.ts"
import type { Scenario } from "./index.ts"

const AUDIT = "F — Terminal compatibility"

/** The required sweep, widest last so later steps default to roomy frames. */
const SIZES: [number, number][] = [
  [80, 24],
  [100, 30],
  [120, 40],
  [160, 50],
  [200, 60],
]

const scenarios: Scenario[] = [
  {
    id: "f1",
    audit: AUDIT,
    title: "Layout integrity: list, Overview, Resources, Diff across the size sweep",
    run: async (env) => {
      const s = await startSession({
        id: "f1",
        audit: AUDIT,
        title: "Layout integrity: list, Overview, Resources, Diff across the size sweep",
        goal: "Check for broken borders, overflowing rows, or content escaping its panel at every swept size.",
        width: SIZES[0]?.[0],
        height: SIZES[0]?.[1],
        ...env,
      })
      await s.begin("1/128")
      for (const [w, h] of SIZES) {
        await s.resize(w, h, `sweep size ${w}x${h}`)
        await s.shot(`f1-${w}x${h}-list`, `Application list at ${w}x${h}`)
        await s.press("RETURN", undefined, "open detail")
        await s.waitFor("Destination")
        await s.shot(`f1-${w}x${h}-overview`, `Detail Overview tab at ${w}x${h}`)
        await s.press("2", undefined, "Resources tab")
        await s.settle(60)
        await s.shot(`f1-${w}x${h}-resources`, `Resources tab at ${w}x${h}`)
        await s.press("3", undefined, "Diff tab")
        await s.settle(60)
        await s.shot(`f1-${w}x${h}-diff`, `Diff tab at ${w}x${h}`)
        await s.press("ESCAPE", undefined, "back to list")
        await s.waitFor("/128")
      }
      return s.finish()
    },
  },
  {
    id: "f2",
    audit: AUDIT,
    title: "Information loss: which columns survive at each width",
    run: async (env) => {
      const s = await startSession({
        id: "f2",
        audit: AUDIT,
        title: "Information loss: which columns survive at each width",
        goal: "See which table columns drop at each width, and whether name/health/sync always remain.",
        width: SIZES[0]?.[0],
        height: SIZES[0]?.[1],
        ...env,
      })
      await s.begin("1/128")
      for (const [w, h] of SIZES) {
        await s.resize(w, h, `sweep size ${w}x${h}`)
        await s.shot(`f2-${w}x${h}-columns`, `Application table header and rows at ${w}x${h}`)
      }
      return s.finish()
    },
  },
  {
    id: "f3",
    audit: AUDIT,
    title: "Dialogs: sync confirmation, sync options, bulk sync (128 apps), command palette",
    run: async (env) => {
      const s = await startSession({
        id: "f3",
        audit: AUDIT,
        title: "Dialogs: sync confirmation, sync options, bulk sync (128 apps), command palette",
        goal: "Confirm every dialog fits at 80x24, including the longest ones, with no cut-off text or buttons.",
        width: 80,
        height: 24,
        ...env,
      })
      await s.begin("1/128")

      await s.press("s", undefined, "open single-app sync confirmation")
      await s.waitFor("Confirm Sync")
      await s.shot("f3-80x24-sync-confirm", "Sync confirmation dialog at 80x24")
      await s.press("ESCAPE")

      await s.press("S", undefined, "open sync options")
      await s.waitFor("Sync Options")
      await s.shot("f3-80x24-sync-options", "Sync options dialog at 80x24")
      await s.pressSeq(["j", "j", "j"], "move to Continue")
      await s.press("RETURN", undefined, "continue to confirm step")
      await s.waitFor("Confirm Sync Options")
      await s.shot("f3-80x24-sync-options-confirm", "Sync options confirm step at 80x24")
      await s.press("ESCAPE")
      await s.press("ESCAPE", undefined, "make sure the dialog is fully closed")

      await s.press("a", { ctrl: true }, "select all 128 visible applications")
      await s.press("s", undefined, "open bulk sync with a full selection")
      await s.waitFor("128 applications")
      await s.shot("f3-80x24-bulk-options", "Bulk sync options dialog (128 apps) at 80x24")
      await s.pressSeq(["j", "j", "j"], "move to Continue")
      await s.press("RETURN", undefined, "continue to confirm step")
      await s.waitFor("Confirm Bulk Sync")
      await s.shot("f3-80x24-bulk-confirm", "Bulk sync confirmation (128 apps, scrollable) at 80x24")
      await s.press("ESCAPE")
      await s.press("X", undefined, "clear selection")

      await s.press("k", { ctrl: true }, "open command palette")
      await s.waitFor("Command")
      await s.shot("f3-80x24-palette", "Command palette at 80x24")
      await s.press("ESCAPE")

      await s.resize(200, 60, "check the same dialog does not grow unreasonably at a huge terminal")
      await s.press("s")
      await s.waitFor("Confirm Sync")
      await s.shot("f3-200x60-sync-confirm", "Sync confirmation dialog at 200x60")
      await s.press("ESCAPE")

      return s.finish()
    },
  },
  {
    id: "f4",
    audit: AUDIT,
    title: "Preview panel breakpoints: measuring the real side/bottom/none thresholds",
    run: async (env) => {
      const s = await startSession({
        id: "f4",
        audit: AUDIT,
        title: "Preview panel breakpoints: measuring the real side/bottom/none thresholds",
        goal: "Find the exact width where the side preview appears, and the exact height where bottom preview appears.",
        width: 120,
        height: 40,
        ...env,
      })
      await s.begin("1/128")

      s.note("Width sweep at fixed height=40, around the documented 130-column side-preview threshold.")
      for (const w of [120, 125, 128, 129, 130, 131, 135, 140]) {
        await s.resize(w, 40)
        await s.shot(`f4-w${w}h40`, `Preview panel at ${w}x40`)
      }

      s.note(
        "Height sweep at fixed width=100 (below the side-preview width), around the documented 22-row bottom-preview threshold.",
      )
      for (const h of [20, 21, 22, 23, 24, 25, 26, 27]) {
        await s.resize(100, h)
        await s.shot(`f4-w100h${h}`, `Preview panel at 100x${h}`)
      }

      return s.finish()
    },
  },
  {
    id: "f5",
    audit: AUDIT,
    title: "Help overlay fit and scrollability",
    run: async (env) => {
      const s = await startSession({
        id: "f5",
        audit: AUDIT,
        title: "Help overlay fit and scrollability",
        goal: "Check the help overlay fits at 80x24 and smaller, and that scrolling is both possible and announced.",
        width: 80,
        height: 24,
        ...env,
      })
      await s.begin("1/128")
      for (const [w, h] of [
        [80, 24],
        [60, 20],
        [40, 10],
      ] as const) {
        await s.resize(w, h)
        await s.press("?", undefined, "open help")
        await s.waitFor("Help")
        await s.shot(`f5-${w}x${h}-help`, `Help overlay at ${w}x${h}`)
        await s.press("j", undefined, "try scrolling down")
        await s.shot(`f5-${w}x${h}-help-scrolled`, `Help overlay after scrolling at ${w}x${h}`)
        await s.press("ESCAPE")
      }
      return s.finish()
    },
  },
  {
    id: "f6",
    audit: AUDIT,
    title: "Resource tree readability at narrow widths",
    run: async (env) => {
      const s = await startSession({
        id: "f6",
        audit: AUDIT,
        title: "Resource tree readability at narrow widths",
        goal: "Check tree indentation and deep nodes stay readable as the terminal narrows.",
        width: 120,
        height: 40,
        ...env,
      })
      await s.begin("1/128")
      await s.press("RETURN", undefined, "open detail for the first app")
      await s.waitFor("Destination")
      await s.press("2", undefined, "Resources tab")
      await s.settle(60)
      await s.press("j", undefined, "move onto a child row")
      await s.press("RETURN", undefined, "expand it further if it has children")
      await s.settle(60)
      for (const [w, h] of [
        [120, 40],
        [80, 24],
        [60, 20],
        [40, 10],
      ] as const) {
        await s.resize(w, h)
        await s.shot(`f6-${w}x${h}-resources`, `Resources tree at ${w}x${h}`)
      }
      return s.finish()
    },
  },
  {
    id: "f7",
    audit: AUDIT,
    title: "Resize behaviour: cursor, filter and selection survive a resize",
    run: async (env) => {
      const s = await startSession({
        id: "f7",
        audit: AUDIT,
        title: "Resize behaviour: cursor, filter and selection survive a resize",
        goal: "Confirm cursor position, active filter and multi-selection are not reset by a terminal resize (Tier A; the SIGWINCH repaint check is done separately against the real binary).",
        width: 120,
        height: 40,
        ...env,
      })
      await s.begin("1/128")

      await s.pressSeq(["j", "j", "j", "j", "j"], "move cursor down 5 rows")
      await s.press(" ", undefined, "select the row under the cursor")
      const cursorBefore = s.state().cursorKey
      const selectedBefore = s.state().selection.size
      await s.shot("f7-before-shrink", "List before shrinking 120x40 -> 80x24")

      await s.resize(80, 24, "shrink")
      await s.shot("f7-after-shrink", "List after shrinking to 80x24")
      const cursorAfterShrink = s.state().cursorKey
      const selectedAfterShrink = s.state().selection.size
      s.note(
        cursorBefore === cursorAfterShrink
          ? `Cursor preserved across shrink (${cursorAfterShrink}).`
          : `Cursor changed on shrink: ${cursorBefore} -> ${cursorAfterShrink}.`,
      )
      s.note(
        selectedBefore === selectedAfterShrink
          ? `Selection count preserved across shrink (${selectedAfterShrink}).`
          : `Selection count changed on shrink: ${selectedBefore} -> ${selectedAfterShrink}.`,
      )

      await s.resize(160, 50, "grow")
      await s.shot("f7-after-grow", "List after growing to 160x50")
      const cursorAfterGrow = s.state().cursorKey
      const selectedAfterGrow = s.state().selection.size
      s.note(
        cursorAfterShrink === cursorAfterGrow
          ? `Cursor preserved across grow (${cursorAfterGrow}).`
          : `Cursor changed on grow: ${cursorAfterShrink} -> ${cursorAfterGrow}.`,
      )
      s.note(
        selectedAfterShrink === selectedAfterGrow
          ? `Selection count preserved across grow (${selectedAfterGrow}).`
          : `Selection count changed on grow: ${selectedAfterShrink} -> ${selectedAfterGrow}.`,
      )

      await s.press("/", undefined, "set a filter before resizing")
      await s.type("health:deg")
      await s.press("RETURN")
      const filterBefore = s.state().filterQuery
      await s.resize(80, 24, "shrink with an active filter")
      const filterAfter = s.state().filterQuery
      await s.shot("f7-filter-after-resize", "Filtered list after resizing with the filter active")
      s.note(
        filterBefore === filterAfter
          ? `Filter preserved across resize ("${filterAfter}").`
          : `Filter changed on resize: "${filterBefore}" -> "${filterAfter}".`,
      )

      return s.finish()
    },
  },
  {
    id: "f8",
    audit: AUDIT,
    title: "Wide-character and long-name handling: CJK, emoji, combining chars",
    run: async (env) => {
      const s = await startSession({
        id: "f8",
        audit: AUDIT,
        title: "Wide-character and long-name handling: CJK, emoji, combining chars",
        goal: "Check that CJK text, emoji and combining characters typed by the user do not break column alignment.",
        width: 100,
        height: 30,
        ...env,
      })
      await s.begin("1/128")

      await s.press("/", undefined, "filter input")
      await s.type("本番環境テスト", "CJK text, three double-width characters per typical glyph")
      await s.shot("f8-filter-cjk", "Filter input with CJK text")
      await s.press("ESCAPE")
      await s.press("ESCAPE", undefined, "clear filter draft fully")

      await s.press("/", undefined, "filter input again")
      await s.type("café 😀 naïve", "emoji + combining/precomposed accented characters")
      await s.shot("f8-filter-emoji", "Filter input with emoji and accented characters")
      await s.press("ESCAPE")
      await s.press("ESCAPE", undefined, "clear filter draft fully")

      await s.press("/", undefined, "filter to the known app with auto-sync disabled")
      await s.type("argo-rollouts-1")
      await s.press("RETURN")
      await s.press("RETURN", undefined, "open its detail screen")
      await s.waitFor("Destination")
      await s.press("b", undefined, "open rollback (always requires typed confirmation)")
      await s.waitFor("Roll Back: ")
      await s.press("RETURN", undefined, "pick the default target revision")
      await s.waitFor("Rollback: ")
      await s.pressSeq(["j", "j"], "move past Prune/Dry Run to Continue")
      await s.press("RETURN")
      await s.waitFor("Confirm Rollback")
      await s.press("RETURN", undefined, "advance to the typed-confirmation step")
      await s.waitFor("permanent")
      await s.type("本番環境", "type CJK text into the typed-confirmation input")
      await s.shot("f8-rollback-typename-cjk", "Rollback typed-confirmation input with CJK text")
      await s.press("ESCAPE")

      return s.finish()
    },
  },
  {
    id: "f9",
    audit: AUDIT,
    title: "Minimum viable size: degradation below 80x24",
    run: async (env) => {
      const s = await startSession({
        id: "f9",
        audit: AUDIT,
        title: "Minimum viable size: degradation below 80x24",
        goal: "See how the app degrades below the documented minimum, and whether it warns the terminal is too small.",
        width: 80,
        height: 24,
        ...env,
      })
      await s.begin("1/128")
      for (const [w, h] of [
        [60, 20],
        [40, 10],
        [39, 9],
        [30, 8],
        [20, 5],
      ] as const) {
        await s.resize(w, h)
        await s.shot(`f9-${w}x${h}`, `Application list at ${w}x${h}`)
        const frame = s.frame()
        s.note(
          frame.includes("too small")
            ? `${w}x${h}: shows the "too small" warning.`
            : `${w}x${h}: no "too small" warning present.`,
        )
      }
      return s.finish()
    },
  },
]

export default scenarios
