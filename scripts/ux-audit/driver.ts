/**
 * Instrumented driver for the UX audit (docs/ux/).
 *
 * Wraps the same `testRender` harness the UI test suite uses
 * (tests/helpers/render-app.tsx) and records, for every single keystroke:
 * the action, the resulting screen and overlay, whether a text input owns the
 * keyboard, the live filter/selection state, and the full text frame.
 *
 * That turns a UX walkthrough into reproducible evidence: step counts and
 * screen-transition counts are measured, not estimated, and any claim in
 * docs/ux/ can be replayed with `bun run scripts/ux-audit/run.ts <id>`.
 *
 * Read-only with respect to the app: it never talks to a real Argo CD, only
 * to the built-in demo data source.
 */
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { ConfigInput } from "../../src/config/schema.ts"
import type { ContextRegistryOptions } from "../../src/runtime/contexts.ts"
import type { Overlay, Screen } from "../../src/stores/app-store.ts"
import { BUILTIN_THEMES, DEFAULT_THEME_ID } from "../../src/themes/builtin.ts"
import { renderApp } from "../../tests/helpers/render-app.tsx"
import { frameToSvg } from "../screenshots-svg.ts"

export interface Modifiers {
  shift?: boolean
  ctrl?: boolean
  meta?: boolean
}

export interface Step {
  n: number
  /** Human-readable action, e.g. `press Enter` or `type "health:deg"`. */
  action: string
  /** Keystrokes a user would physically make for this step. */
  keys: number
  width: number
  height: number
  screen: string
  overlay: string
  /** True while a text input owns the keyboard. */
  input: boolean
  filter: string
  quick: string
  sort: string
  cursor: string
  selected: number
  toast: string
  /** Screenshot file written at this step, if any. */
  shot?: string
  note?: string
  frame: string
}

export interface ScenarioResult {
  id: string
  title: string
  audit: string
  goal: string
  context: string
  theme: string
  startSize: string
  steps: Step[]
  /** Keystrokes across the whole scenario. */
  keys: number
  /** Number of times the screen label changed. */
  transitions: number
  shots: string[]
  findings: string[]
  outcome: "success" | "failed" | "blocked"
  failure?: string
}

export interface SessionOptions {
  id: string
  title: string
  /** Which audit this belongs to, e.g. "A — First-time user". */
  audit: string
  /** What the user is trying to achieve. */
  goal: string
  width?: number
  height?: number
  theme?: string
  context?: string
  config?: ConfigInput
  registry?: Partial<ContextRegistryOptions>
  /** Directory for transcripts (.md/.json). */
  outDir: string
  /** Directory for SVG screenshots. */
  shotDir: string
  /** Capture SVG screenshots (off makes a run much faster). */
  svg?: boolean
}

function describeScreen(screen: Screen): string {
  if (screen.name === "application-detail") {
    return `application-detail:${screen.appNamespace}/${screen.appName}`
  }
  return screen.name
}

function describeOverlay(overlay: Overlay): string {
  if (overlay === null) return "-"
  if (typeof overlay === "string") return overlay
  switch (overlay.kind) {
    case "sync":
      return `sync(${overlay.mode}${overlay.resources ? `, ${overlay.resources.length} resources` : ""})`
    case "palette":
      return "palette"
    case "bulk":
      return "bulk"
    case "rollback":
      return `rollback(${overlay.entryId})`
    case "autoSync":
      return `autoSync(${overlay.appKey})`
    default:
      return "unknown"
  }
}

/** Only `name: value` pairs that a reader of the transcript would care about. */
function stateOf(state: AppStateLike) {
  return {
    screen: describeScreen(state.screen),
    overlay: describeOverlay(state.overlay),
    input: state.inputMode,
    filter: state.filterQuery || (state.inputMode ? state.filterDraft : ""),
    quick: state.quickFilter,
    sort: `${state.sort.key} ${state.sort.direction}`,
    cursor: state.cursorKey ?? "-",
    selected: state.selection.size,
    toast: state.toast ? `${state.toast.level}: ${state.toast.message}` : "-",
  }
}

interface AppStateLike {
  screen: Screen
  overlay: Overlay
  inputMode: boolean
  filterQuery: string
  filterDraft: string
  quickFilter: string
  sort: { key: string; direction: string }
  cursorKey: string | undefined
  selection: ReadonlySet<string>
  toast: { level: string; message: string } | undefined
}

export type Session = Awaited<ReturnType<typeof startSession>>

export async function startSession(options: SessionOptions) {
  const width = options.width ?? 120
  const height = options.height ?? 40
  const themeId = options.theme ?? options.config?.theme ?? DEFAULT_THEME_ID
  const theme = BUILTIN_THEMES.find((t) => t.id === themeId)
  if (!theme) throw new Error(`Unknown theme "${themeId}"`)

  const app = await renderApp({
    width,
    height,
    context: options.context,
    config: { ...options.config, theme: themeId },
    registry: options.registry,
  })

  const steps: Step[] = []
  const shots: string[] = []
  const findings: string[] = []
  let size = { width, height }
  let keys = 0
  let n = 0

  const record = (action: string, usedKeys: number, note?: string): Step => {
    const state = app.store.getState() as unknown as AppStateLike
    n += 1
    keys += usedKeys
    const step: Step = {
      n,
      action,
      keys: usedKeys,
      width: size.width,
      height: size.height,
      ...stateOf(state),
      note,
      frame: app.frame(),
    }
    steps.push(step)
    return step
  }

  /** Records the opening frame before any input. */
  const begin = async (waitFor?: string, note?: string) => {
    if (waitFor) await app.waitForText(waitFor)
    else await app.settle(40)
    record("start", 0, note)
  }

  const press = async (key: string, modifiers?: Modifiers, note?: string) => {
    const label = [
      modifiers?.ctrl ? "Ctrl" : "",
      modifiers?.shift ? "Shift" : "",
      modifiers?.meta ? "Alt" : "",
      key,
    ]
      .filter(Boolean)
      .join("+")
    await app.press(key, modifiers)
    return record(`press ${label}`, 1, note)
  }

  /** A sequence like `g g`, counted as the keystrokes a user actually makes. */
  const pressSeq = async (keyList: string[], note?: string) => {
    for (const key of keyList) await app.press(key)
    return record(`press ${keyList.join(" ")}`, keyList.length, note)
  }

  const typeText = async (text: string, note?: string) => {
    await app.type(text)
    return record(`type "${text}"`, text.length, note)
  }

  const resize = async (w: number, h: number, note?: string) => {
    await app.resize(w, h)
    size = { width: w, height: h }
    return record(`resize ${w}x${h}`, 0, note)
  }

  /** Waits for text without counting a step; throws with the frame attached. */
  const waitFor = (text: string) => app.waitForText(text)

  const settle = (ms?: number) => app.settle(ms)

  /** Writes an SVG screenshot and attaches its name to the current step. */
  const shot = async (name: string, caption: string) => {
    const file = `${name}.svg`
    if (options.svg !== false) {
      await mkdir(options.shotDir, { recursive: true })
      const svg = frameToSvg(app.setup.captureSpans(), {
        backgroundColor: theme.colors.background,
        title: caption,
      })
      await writeFile(join(options.shotDir, file), svg, "utf8")
    }
    const last = steps.at(-1)
    if (last) last.shot = file
    shots.push(file)
    return file
  }

  /** An observation to carry into the report; not a key press. */
  const note = (text: string) => {
    findings.push(text)
    const last = steps.at(-1)
    if (last) last.note = last.note ? `${last.note} | ${text}` : text
  }

  const frame = () => app.frame()
  const store = app.store
  const state = () => app.store.getState() as unknown as AppStateLike

  const finish = async (outcome: ScenarioResult["outcome"] = "success", failure?: string) => {
    const transitions = steps.reduce((count, step, i) => {
      const prev = steps[i - 1]
      return prev && prev.screen !== step.screen ? count + 1 : count
    }, 0)
    const result: ScenarioResult = {
      id: options.id,
      title: options.title,
      audit: options.audit,
      goal: options.goal,
      context: options.context ?? "demo-dev",
      theme: themeId,
      startSize: `${width}x${height}`,
      steps,
      keys,
      transitions,
      shots,
      findings,
      outcome,
      failure,
    }
    await app.destroy()
    await writeResult(result, options.outDir)
    return result
  }

  const destroy = () => app.destroy()

  return {
    app,
    store,
    state,
    begin,
    press,
    pressSeq,
    type: typeText,
    resize,
    waitFor,
    settle,
    shot,
    note,
    frame,
    finish,
    destroy,
  }
}

export async function writeResult(result: ScenarioResult, outDir: string): Promise<void> {
  await mkdir(outDir, { recursive: true })
  const meta = { ...result, steps: result.steps.map(({ frame: _frame, ...rest }) => rest) }
  await writeFile(join(outDir, `${result.id}.json`), `${JSON.stringify(meta, null, 2)}\n`, "utf8")
  await writeFile(join(outDir, `${result.id}.md`), renderTranscript(result), "utf8")
}

function renderTranscript(result: ScenarioResult): string {
  const lines: string[] = []
  lines.push(`# ${result.id} — ${result.title}`)
  lines.push("")
  lines.push(`- Audit: ${result.audit}`)
  lines.push(`- Goal: ${result.goal}`)
  lines.push(`- Context: \`${result.context}\`  Theme: \`${result.theme}\`  Size: ${result.startSize}`)
  lines.push(`- Keystrokes: **${result.keys}**  Screen transitions: **${result.transitions}**`)
  lines.push(`- Outcome: **${result.outcome}**${result.failure ? ` — ${result.failure}` : ""}`)
  lines.push("")
  if (result.findings.length > 0) {
    lines.push("## Observations")
    lines.push("")
    for (const finding of result.findings) lines.push(`- ${finding}`)
    lines.push("")
  }
  lines.push("## Steps")
  lines.push("")
  lines.push("| # | Action | Keys | Screen | Overlay | Input | Filter | Sel |")
  lines.push("| - | ------ | ---- | ------ | ------- | ----- | ------ | --- |")
  for (const step of result.steps) {
    const cells = [
      String(step.n),
      step.action,
      String(step.keys),
      step.screen,
      step.overlay,
      step.input ? "yes" : "",
      step.filter || "",
      step.selected > 0 ? String(step.selected) : "",
    ]
    lines.push(`| ${cells.join(" | ")} |`)
  }
  lines.push("")
  lines.push("## Frames")
  lines.push("")
  for (const step of result.steps) {
    lines.push(`### Step ${step.n} — ${step.action} (${step.width}x${step.height})`)
    lines.push("")
    if (step.note) lines.push(`> ${step.note}`, "")
    if (step.shot) lines.push(`> Screenshot: \`${step.shot}\``, "")
    lines.push("```")
    lines.push(step.frame)
    lines.push("```")
    lines.push("")
  }
  return lines.join("\n")
}
