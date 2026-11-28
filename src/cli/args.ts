import { parseArgs } from "node:util"

export interface CliOptions {
  context?: string
  server?: string
  readonly: boolean
  theme?: string
  demo: boolean
  debug: boolean
  config?: string
  version: boolean
  help: boolean
}

export class CliUsageError extends Error {
  override name = "CliUsageError"
}

export const USAGE = `argolume — a modern terminal UI for Argo CD

Usage:
  argolume [options]

Options:
  -c, --context <name>   Start with this context from config.yaml
  -s, --server <url>     Connect to a server not in config.yaml (token from $ARGOCD_AUTH_TOKEN)
      --readonly         Block every state-changing operation for all contexts
      --theme <id>       Color theme (e.g. tokyo-night, catppuccin-mocha, dracula)
      --demo             Run against built-in mock data; never contacts Argo CD
      --config <file>    Use an alternative config.yaml
      --debug            Log at debug level to $XDG_STATE_HOME/argolume/argolume.log
  -v, --version          Print version
  -h, --help             Show this help

Tokens are never accepted on the command line (they would leak into shell
history and process lists). Configure tokenEnv per context instead.
`

const FORBIDDEN = new Set(["--token", "--auth-token", "--password"])

export function parseCliArgs(argv: string[]): CliOptions {
  for (const arg of argv) {
    const flag = arg.split("=")[0] ?? ""
    if (FORBIDDEN.has(flag)) {
      throw new CliUsageError(
        `${flag} is not supported: passing credentials as arguments exposes them in shell history and process lists.\n` +
          "Export the token in an environment variable and set tokenEnv for the context (or use $ARGOCD_AUTH_TOKEN with --server).",
      )
    }
  }
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: true,
      options: {
        context: { type: "string", short: "c" },
        server: { type: "string", short: "s" },
        readonly: { type: "boolean", default: false },
        theme: { type: "string" },
        demo: { type: "boolean", default: false },
        debug: { type: "boolean", default: false },
        config: { type: "string" },
        version: { type: "boolean", short: "v", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    })
    if (positionals.length > 0) throw new CliUsageError(`Unexpected argument: ${positionals[0]}`)
    if (values.demo && values.server) throw new CliUsageError("--demo cannot be combined with --server")
    return {
      context: values.context,
      server: values.server,
      readonly: values.readonly ?? false,
      theme: values.theme,
      demo: values.demo ?? false,
      debug: values.debug ?? false,
      config: values.config,
      version: values.version ?? false,
      help: values.help ?? false,
    }
  } catch (error) {
    if (error instanceof CliUsageError) throw error
    throw new CliUsageError((error as Error).message)
  }
}
