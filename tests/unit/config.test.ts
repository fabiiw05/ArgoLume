import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { formatDuration, parseDuration } from "../../src/config/duration.ts"
import { ConfigError } from "../../src/config/errors.ts"
import { loadConfig, validateConfig } from "../../src/config/loader.ts"
import { configDir, resolvePaths, stateDir } from "../../src/config/paths.ts"
import { readState, writeState } from "../../src/config/state.ts"

const dir = mkdtempSync(join(tmpdir(), "argolume-config-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function issuesOf(fn: () => unknown) {
  try {
    fn()
  } catch (error) {
    if (error instanceof ConfigError) return error.issues
    throw error
  }
  throw new Error("expected ConfigError")
}

describe("durations", () => {
  test("parses common formats", () => {
    expect(parseDuration("15s")).toBe(15_000)
    expect(parseDuration("500ms")).toBe(500)
    expect(parseDuration("1m30s")).toBe(90_000)
    expect(parseDuration("2h")).toBe(7_200_000)
    expect(parseDuration(10)).toBe(10_000)
    expect(parseDuration("fast")).toBeUndefined()
    expect(parseDuration("10")).toBeUndefined()
  })
  test("formats", () => {
    expect(formatDuration(30_000)).toBe("30s")
    expect(formatDuration(90_000)).toBe("1m30s")
    expect(formatDuration(120_000)).toBe("2m")
  })
})

describe("config validation", () => {
  test("applies defaults for an empty file", () => {
    const config = validateConfig({}, "config.yaml")
    expect(config.theme).toBe("tokyo-night")
    expect(config.refresh.interval).toBe(15_000)
    expect(config.refresh.strategy).toBe("poll")
    expect(config.operations.maxConcurrency).toBe(3)
    expect(config.ui.icons).toBe(true)
    expect(config.contexts).toEqual([])
  })

  test("accepts the documented example", () => {
    const config = validateConfig(
      {
        theme: "dracula",
        refresh: { interval: "30s", strategy: "watch" },
        contexts: [
          {
            name: "production",
            server: "https://argocd-prod.example.com",
            tokenEnv: "ARGOCD_PROD_TOKEN",
            readOnly: true,
            production: true,
          },
        ],
        ui: { icons: false },
        logging: { level: "debug" },
      },
      "config.yaml",
    )
    expect(config.contexts[0]?.readOnly).toBe(true)
    expect(config.contexts[0]?.insecure).toBe(false)
    expect(config.contexts[0]?.timeout).toBe(15_000)
    expect(config.refresh.interval).toBe(30_000)
    expect(config.refresh.strategy).toBe("watch")
  })

  test("rejects an unknown refresh strategy and an out-of-range concurrency", () => {
    const issues = issuesOf(() =>
      validateConfig(
        { refresh: { strategy: "longpoll" }, operations: { maxConcurrency: 50 } },
        "config.yaml",
      ),
    )
    const paths = issues.map((i) => i.path)
    expect(paths).toContain("refresh.strategy")
    expect(paths).toContain("operations.maxConcurrency")
  })

  test("rejects plaintext credentials with a fix hint", () => {
    const issues = issuesOf(() =>
      validateConfig(
        { contexts: [{ name: "prod", server: "https://x", token: "secret-value" }] },
        "config.yaml",
      ),
    )
    expect(issues[0]?.path).toBe("contexts[0].token")
    expect(issues[0]?.hint).toContain("tokenEnv")
    expect(JSON.stringify(issues)).not.toContain("secret-value")
  })

  test("reports unknown keys, bad values and duplicates with paths", () => {
    const issues = issuesOf(() =>
      validateConfig(
        {
          refresh: { interval: "1s" },
          colour: "red",
          contexts: [
            { name: "a", server: "https://a" },
            { name: "a", server: "https://b", tokenEnv: "not valid" },
          ],
        },
        "config.yaml",
      ),
    )
    const paths = issues.map((i) => i.path)
    expect(paths).toContain("refresh.interval")
    expect(paths).toContain("")
    expect(paths).toContain("contexts[1].tokenEnv")
    expect(paths).toContain("contexts[1].name")
  })

  test("accepts each credential source", () => {
    const cliContext = validateConfig(
      {
        contexts: [
          { name: "a", server: "https://a", credentials: { type: "cliContext", cliContext: "a-cli" } },
        ],
      },
      "config.yaml",
    )
    expect(cliContext.contexts[0]?.credentials).toMatchObject({ type: "cliContext", cliContext: "a-cli" })

    const session = validateConfig(
      {
        contexts: [
          {
            name: "b",
            server: "https://b",
            credentials: { type: "session", username: "admin", passwordEnv: "ARGOCD_B_PASSWORD" },
          },
        ],
      },
      "config.yaml",
    )
    expect(session.contexts[0]?.credentials).toMatchObject({ type: "session", username: "admin" })

    const command = validateConfig(
      {
        contexts: [
          {
            name: "c",
            server: "https://c",
            credentials: { type: "command", command: ["op", "read", "op://vault/argocd/token"] },
          },
        ],
      },
      "config.yaml",
    )
    expect(command.contexts[0]?.credentials).toMatchObject({ type: "command" })
    expect(command.contexts[0]?.credentials && "timeout" in command.contexts[0].credentials).toBe(true)
  })

  test("rejects tokenEnv and credentials together on the same context", () => {
    const issues = issuesOf(() =>
      validateConfig(
        {
          contexts: [
            {
              name: "a",
              server: "https://a",
              tokenEnv: "A_TOKEN",
              credentials: { type: "cliContext", cliContext: "a-cli" },
            },
          ],
        },
        "config.yaml",
      ),
    )
    expect(issues[0]?.path).toBe("contexts[0].credentials")
    expect(issues[0]?.message).toContain("mutually exclusive")
  })

  test("rejects an unknown credentials.type and a credentials object missing its required fields", () => {
    const badType = issuesOf(() =>
      validateConfig(
        { contexts: [{ name: "a", server: "https://a", credentials: { type: "oidc" } }] },
        "config.yaml",
      ),
    )
    expect(badType.length).toBeGreaterThan(0)

    const missingFields = issuesOf(() =>
      validateConfig(
        { contexts: [{ name: "a", server: "https://a", credentials: { type: "command", command: [] } }] },
        "config.yaml",
      ),
    )
    expect(missingFields.map((i) => i.path)).toContain("contexts[0].credentials.command")
  })

  test("rejects an unknown key inside credentials (strict object)", () => {
    const issues = issuesOf(() =>
      validateConfig(
        {
          contexts: [
            {
              name: "a",
              server: "https://a",
              credentials: { type: "session", username: "admin", password: "plaintext" },
            },
          ],
        },
        "config.yaml",
      ),
    )
    // The generic plaintext-secret scan catches `password:` before the schema even runs.
    expect(issues[0]?.path).toBe("contexts[0].credentials.password")
    expect(issues[0]?.hint).toContain("tokenEnv")
  })

  test("reports YAML syntax errors with a location", () => {
    const file = join(dir, "broken.yaml")
    writeFileSync(file, "theme: [unclosed\n")
    const issues = issuesOf(() => loadConfig(file))
    expect(issues[0]?.path).toMatch(/line \d+/)
  })

  test("formats errors for the terminal", () => {
    const error = new ConfigError("/x/config.yaml", [{ path: "theme", message: "bad", hint: "fix it" }])
    expect(error.format()).toContain("theme — bad")
    expect(error.format()).toContain("fix it")
  })

  test("uses defaults when the file does not exist", () => {
    const loaded = loadConfig(join(dir, "missing.yaml"))
    expect(loaded.file).toBeUndefined()
    expect(loaded.config.theme).toBe("tokyo-night")
  })

  // The shipped example is what users copy, so it must stay valid as the schema evolves.
  test("examples/config.yaml is valid", () => {
    const loaded = loadConfig(join(import.meta.dir, "../../examples/config.yaml"))
    expect(loaded.file).toBeDefined()
    expect(loaded.config.contexts.length).toBeGreaterThan(0)
  })
})

describe("paths", () => {
  test("follows XDG variables", () => {
    expect(configDir({ XDG_CONFIG_HOME: "/xdg/config" })).toBe("/xdg/config/argolume")
    expect(stateDir({ XDG_STATE_HOME: "/xdg/state" })).toBe("/xdg/state/argolume")
    // Relative XDG paths are invalid per spec and ignored.
    expect(configDir({ XDG_CONFIG_HOME: "relative" })).toEndWith("/.config/argolume")
    const paths = resolvePaths({ ARGOLUME_CONFIG_DIR: "/c", ARGOLUME_STATE_DIR: "/s" })
    expect(paths.config).toBe("/c/config.yaml")
    expect(paths.keybindings).toBe("/c/keybindings.yaml")
    expect(paths.themes).toBe("/c/themes")
    expect(paths.state).toBe("/s/state.json")
  })
})

describe("state", () => {
  test("round-trips and tolerates corruption", () => {
    const file = join(dir, "state", "state.json")
    expect(readState(file)).toEqual({})
    writeState(file, { lastContext: "prod" })
    writeState(file, { theme: "nord" })
    expect(readState(file)).toEqual({ lastContext: "prod", theme: "nord" })
    writeFileSync(file, "{not json")
    expect(readState(file)).toEqual({})
  })
})
