#!/usr/bin/env bun
import { chmodSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { assertStartupLog, assertVersionOutput } from "./smoke-test-checks.ts"

// Long enough on a GitHub-hosted runner for the renderer to finish its first
// paint; short enough to keep the matrix fast. Validated locally at 6s on
// linux/amd64 (see docs/RELEASING.md).
const RUN_MS = 6000

async function main(): Promise<void> {
  const [binary, expectedVersion] = process.argv.slice(2)
  if (!binary || !expectedVersion) {
    console.error("usage: smoke-test.ts <path-to-binary> <expected-version>")
    process.exit(2)
  }
  chmodSync(binary, 0o755)

  const versionProc = Bun.spawnSync([binary, "--version"], { stdout: "pipe", stderr: "pipe" })
  if (versionProc.exitCode !== 0) {
    throw new Error(`--version exited ${versionProc.exitCode}; stderr: ${versionProc.stderr.toString()}`)
  }
  const versionOut = versionProc.stdout.toString()
  assertVersionOutput(versionOut, expectedVersion)
  console.log(`--version: ${versionOut.trim()}`)

  const stateDir = mkdtempSync(join(tmpdir(), "argolume-smoke-"))
  const logFile = join(stateDir, "argolume.log")
  const proc = Bun.spawn([binary, "--demo", "--debug"], {
    stdin: "ignore",
    stdout: "ignore",
    stderr: "pipe",
    env: { ...process.env, ARGOLUME_STATE_DIR: stateDir, ARGOLUME_CONFIG_DIR: join(stateDir, "config") },
  })

  const ranFullDuration = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      proc.kill("SIGTERM")
      resolve(true)
    }, RUN_MS)
    proc.exited.then(() => {
      clearTimeout(timer)
      resolve(false)
    })
  })
  const exitCode = await proc.exited
  const stderr = await new Response(proc.stderr).text()

  if (!ranFullDuration) {
    throw new Error(
      `--demo exited with code ${exitCode} after less than ${RUN_MS}ms (expected it to keep rendering until ` +
        `killed); this usually means the native OpenTUI library failed to load. stderr:\n${stderr}`,
    )
  }

  let log: string
  try {
    log = readFileSync(logFile, "utf8")
  } catch {
    throw new Error(`no log file at ${logFile}; the renderer may never have started`)
  }
  assertStartupLog(log)
  rmSync(stateDir, { recursive: true, force: true })

  console.log(`--demo: renderer (native OpenTUI library) started and ran for ${RUN_MS}ms without error`)
}

await main().catch((error) => {
  console.error(`smoke test failed: ${(error as Error).message}`)
  process.exit(1)
})
