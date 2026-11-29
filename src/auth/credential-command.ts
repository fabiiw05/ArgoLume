import { ArgoApiError } from "../api/errors.ts"
import { redact, registerSecret } from "../utils/redact.ts"
import type { CredentialProvider } from "./credentials.ts"

export interface CommandResult {
  stdout: string
  exitCode: number
  timedOut: boolean
}

/** Runs argv (never a shell string) and collects stdout, exit code and whether it timed out. */
export type CommandRunner = (argv: readonly string[], timeoutMs: number) => Promise<CommandResult>

async function defaultCommandRunner(argv: readonly string[], timeoutMs: number): Promise<CommandResult> {
  const proc = Bun.spawn([...argv], { stdout: "pipe", stderr: "pipe", stdin: "ignore" })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    proc.kill()
  }, timeoutMs)
  try {
    const [stdout, exitCode] = await Promise.all([new Response(proc.stdout).text(), proc.exited])
    return { stdout, exitCode, timedOut }
  } finally {
    clearTimeout(timer)
  }
}

function describeCommand(argv: readonly string[]): string {
  return argv.map((arg) => JSON.stringify(arg)).join(" ")
}

/**
 * Runs an external command (e.g. `op read op://vault/argocd/token`) to fetch
 * a bearer token. The argv is passed straight to the process, never through
 * a shell, so there is no shell-injection surface. Output is treated as a
 * secret and never echoed in errors; the token is cached in memory until
 * `invalidate()` is called, so the command does not run on every request.
 */
export class CommandCredentialProvider implements CredentialProvider {
  readonly source: string
  private cached?: string

  constructor(
    private readonly contextName: string,
    private readonly command: readonly string[],
    private readonly timeoutMs: number = 10_000,
    private readonly run: CommandRunner = defaultCommandRunner,
  ) {
    this.source = `command (${command[0] ?? ""})`
  }

  invalidate(): void {
    this.cached = undefined
  }

  async getToken(): Promise<string | undefined> {
    if (this.cached !== undefined) return this.cached

    const label = `Credential command for context "${this.contextName}" (${describeCommand(this.command)})`
    let result: CommandResult
    try {
      result = await this.run(this.command, this.timeoutMs)
    } catch (error) {
      throw new ArgoApiError(
        "authentication",
        `${label} could not be started: ${redact(error instanceof Error ? error.message : String(error))}`,
        { hint: `Check that "${this.command[0] ?? ""}" is installed and on PATH.` },
      )
    }
    if (result.timedOut) {
      throw new ArgoApiError("timeout", `${label} timed out after ${this.timeoutMs}ms`)
    }
    if (result.exitCode !== 0) {
      throw new ArgoApiError("authentication", `${label} exited with code ${result.exitCode}`)
    }
    const token = result.stdout.trim()
    if (!token) {
      throw new ArgoApiError("authentication", `${label} produced no output`)
    }
    registerSecret(token)
    this.cached = token
    return token
  }
}
