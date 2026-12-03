/**
 * Replays the UX audit scenarios behind docs/ux/ and writes the evidence.
 *
 *   bun run scripts/ux-audit/run.ts                 # every scenario
 *   bun run scripts/ux-audit/run.ts a1 a2           # only these
 *   bun run scripts/ux-audit/run.ts --list          # ids and titles
 *   bun run scripts/ux-audit/run.ts --out DIR       # transcripts elsewhere
 *   bun run scripts/ux-audit/run.ts --no-svg        # skip screenshots (faster)
 *
 * Transcripts (`<id>.md` with every frame, `<id>.json` with step metadata) go
 * to `--out`, which defaults to a temp directory because they are large and
 * regenerable. Screenshots go to docs/ux/screenshots/ and are committed:
 * they are the evidence the written findings point at.
 *
 * Everything runs against the built-in demo data with the clock pinned, so
 * output is identical between runs and never touches a real Argo CD.
 */
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { installFixedClock } from "./clock.ts"

installFixedClock()

// Imported after the clock is pinned so every module that reads the clock at
// render time sees the fixed instant (same pattern as scripts/screenshots.ts).
const { scenarios } = await import("./scenarios/index.ts")
const { writeSummary } = await import("./summary.ts")

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
const argv = process.argv.slice(2)

if (argv.includes("--list")) {
  for (const scenario of scenarios) {
    console.log(`${scenario.id.padEnd(6)} ${scenario.audit.padEnd(34)} ${scenario.title}`)
  }
  process.exit(0)
}

const outFlag = argv.indexOf("--out")
const outDir = outFlag >= 0 ? resolve(argv[outFlag + 1] ?? ".") : join(tmpdir(), "argolume-ux-audit")
const svg = !argv.includes("--no-svg")
const shotDir = join(repoRoot, "docs", "ux", "screenshots")
const ids = argv.filter((arg, i) => !arg.startsWith("--") && i !== outFlag + 1)
const selected = ids.length > 0 ? scenarios.filter((s) => ids.includes(s.id)) : scenarios

if (selected.length === 0) {
  console.error(`No scenario matched ${ids.join(", ")}. Use --list to see the ids.`)
  process.exit(1)
}

console.log(`Running ${selected.length} scenario(s)`)
console.log(`  transcripts → ${outDir}`)
console.log(`  screenshots → ${svg ? shotDir : "(skipped)"}`)
console.log("")

const results = []
let failed = 0

for (const scenario of selected) {
  const started = performance.now()
  try {
    const result = await scenario.run({ outDir, shotDir, svg })
    const ms = Math.round(performance.now() - started)
    const flag = result.outcome === "success" ? "ok  " : result.outcome === "blocked" ? "skip" : "FAIL"
    if (result.outcome === "failed") failed += 1
    console.log(
      `${flag} ${result.id.padEnd(6)} ${result.steps.length} steps, ${result.keys} keys, ` +
        `${result.transitions} transitions, ${result.shots.length} shots  (${ms} ms)  ${result.title}`,
    )
    if (result.failure) console.log(`       ${result.failure}`)
    results.push(result)
  } catch (error) {
    failed += 1
    console.log(`FAIL ${scenario.id.padEnd(6)} ${scenario.title}`)
    console.log(`       ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`)
  }
}

await writeSummary(results, outDir)
console.log("")
console.log(
  `${results.length} scenario(s) recorded, ${failed} failed. Summary: ${join(outDir, "SUMMARY.md")}`,
)
if (failed > 0) process.exit(1)
