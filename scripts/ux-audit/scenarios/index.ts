/** Every audit scenario, in report order. */
import type { ScenarioResult } from "../driver.ts"

export interface ScenarioEnv {
  outDir: string
  shotDir: string
  svg: boolean
}

export interface Scenario {
  id: string
  /** Which audit section of docs/ux/AUDIT.md this belongs to. */
  audit: string
  title: string
  run: (env: ScenarioEnv) => Promise<ScenarioResult>
}

const modules = [
  await import("./a-first-run.ts"),
  await import("./b-incident.ts"),
  await import("./c-navigation.ts"),
  await import("./d-visual.ts"),
  await import("./e-safety.ts"),
  await import("./f-terminal.ts"),
  await import("./g-errors.ts"),
]

export const scenarios: Scenario[] = modules.flatMap((m) => m.default)
