import { describe, expect, test } from "bun:test"
import { ArgoApiError } from "../../src/api/errors.ts"
import { detectCapabilities, parseSemver } from "../../src/api/version.ts"
import { CliUsageError, parseCliArgs } from "../../src/cli/args.ts"
import { assertWritable, canMutate } from "../../src/commands/guard.ts"
import { applicationWebUrl } from "../../src/commands/open-browser.ts"
import { configSchema } from "../../src/config/schema.ts"
import { connectionStatus, MAX_BACKOFF_MS, pollInterval, queryKeys } from "../../src/hooks/queries.ts"
import { ContextRegistry } from "../../src/runtime/contexts.ts"
import { createAppStore } from "../../src/stores/app-store.ts"
import { redact, registerSecret } from "../../src/utils/redact.ts"

const config = configSchema.parse({
  contexts: [
    { name: "dev", server: "https://argocd-dev.example.com", tokenEnv: "DEV_TOKEN" },
    {
      name: "prod",
      server: "argocd-prod.example.com",
      tokenEnv: "PROD_TOKEN",
      readOnly: true,
      production: true,
    },
  ],
  currentContext: "dev",
})

describe("ContextRegistry", () => {
  test("creates one isolated data source per context", () => {
    const r = new ContextRegistry(config, { demo: false, readOnlyFlag: false, env: {} })
    const dev = r.dataSource("dev")
    expect(r.dataSource("dev")).toBe(dev)
    expect(r.dataSource("prod")).not.toBe(dev)
    expect(r.get("prod")?.server).toBe("https://argocd-prod.example.com")
    expect(r.get("prod")?.readOnly).toBe(true)
    expect(r.get("dev")?.readOnly).toBe(false)
    expect(r.get("dev")?.credentialSource).toBe("$DEV_TOKEN")
    expect(() => r.dataSource("missing")).toThrow()
  })

  test("--readonly forces every context read-only", () => {
    const r = new ContextRegistry(config, { demo: false, readOnlyFlag: true, env: {} })
    expect(r.list().every((c) => c.readOnly)).toBe(true)
    expect(r.dataSource("dev").readOnly).toBe(true)
  })

  test("--server adds an ad-hoc context using $ARGOCD_AUTH_TOKEN", () => {
    const r = new ContextRegistry(config, {
      demo: false,
      readOnlyFlag: false,
      serverFlag: "https://argo.local:8443",
      env: {},
    })
    expect(r.list()[0]).toMatchObject({ name: "argo.local", credentialSource: "$ARGOCD_AUTH_TOKEN" })
  })

  test("--server is never shadowed by a configured context with the same name", () => {
    const r = new ContextRegistry(config, {
      demo: false,
      readOnlyFlag: false,
      serverFlag: "https://dev",
      env: {},
    })
    const withDev = new ContextRegistry(
      configSchema.parse({ contexts: [{ name: "dev", server: "https://other.example.com" }] }),
      { demo: false, readOnlyFlag: false, serverFlag: "https://dev", env: {} },
    )
    expect(withDev.list()[0]).toMatchObject({ name: "dev-cli", server: "https://dev" })
    expect(withDev.get("dev")?.server).toBe("https://other.example.com")
    expect(r.list()[0]?.server).toBe("https://dev")
  })

  test("initial context precedence: flag > last used > configured > first", () => {
    const r = new ContextRegistry(config, { demo: false, readOnlyFlag: false, env: {} })
    expect(r.initialContext("prod", "dev", "dev")).toBe("prod")
    expect(r.initialContext("nope", "dev", "dev")).toBeUndefined()
    expect(r.initialContext(undefined, "prod", "dev")).toBe("prod")
    expect(r.initialContext(undefined, "gone", "dev")).toBe("dev")
    expect(r.initialContext(undefined, undefined, undefined)).toBe("dev")
  })

  test("demo mode exposes mock contexts only, with a read-only production", () => {
    const r = new ContextRegistry(config, { demo: true, readOnlyFlag: false, env: {}, mockLatencyMs: 0 })
    expect(r.list().map((c) => c.name)).toEqual([
      "demo-dev",
      "demo-stg",
      "demo-prod",
      "demo-auth-error",
      "demo-network-error",
    ])
    expect(r.get("demo-prod")).toMatchObject({ production: true, readOnly: true })
    expect(r.dataSource("demo-dev").kind).toBe("mock")
  })

  test("mock contexts simulate failures", async () => {
    const r = new ContextRegistry(config, { demo: true, readOnlyFlag: false, env: {}, mockLatencyMs: 0 })
    expect(
      (
        (await r
          .dataSource("demo-auth-error")
          .listApplications()
          .catch((e) => e)) as ArgoApiError
      ).kind,
    ).toBe("authentication")
    expect(
      (
        (await r
          .dataSource("demo-network-error")
          .listApplications()
          .catch((e) => e)) as ArgoApiError
      ).kind,
    ).toBe("network")
    const apps = await r.dataSource("demo-dev").listApplications()
    expect(apps).toHaveLength(128)
    const one = await r
      .dataSource("demo-dev")
      .getApplication({ name: apps[0]?.name ?? "", namespace: "argocd" })
    expect(one.name).toBe(apps[0]?.name ?? "")
  })
})

describe("ContextRegistry credential wiring", () => {
  test("picks the env-var provider by default and describes it", () => {
    const r = new ContextRegistry(config, { demo: false, readOnlyFlag: false, env: {} })
    expect(r.get("dev")?.credentialSource).toBe("$DEV_TOKEN")
  })

  test("describes an argocd-CLI-import context without touching disk", () => {
    const withCli = configSchema.parse({
      contexts: [
        {
          name: "sso",
          server: "https://argocd-sso.example.com",
          credentials: { type: "cliContext", cliContext: "sso-cli" },
        },
      ],
    })
    const r = new ContextRegistry(withCli, { demo: false, readOnlyFlag: false, env: {} })
    expect(r.get("sso")?.credentialSource).toBe('argocd CLI context "sso-cli"')
  })

  test("describes a session-login context", () => {
    const withSession = configSchema.parse({
      contexts: [
        {
          name: "legacy",
          server: "https://argocd-legacy.example.com",
          credentials: { type: "session", username: "admin", passwordEnv: "LEGACY_PASSWORD" },
        },
      ],
    })
    const r = new ContextRegistry(withSession, { demo: false, readOnlyFlag: false, env: {} })
    expect(r.get("legacy")?.credentialSource).toBe('session login as "admin"')
  })

  test("describes an external-command context", () => {
    const withCommand = configSchema.parse({
      contexts: [
        {
          name: "vault",
          server: "https://argocd-vault.example.com",
          credentials: { type: "command", command: ["op", "read", "op://vault/argocd/token"] },
        },
      ],
    })
    const r = new ContextRegistry(withCommand, { demo: false, readOnlyFlag: false, env: {} })
    expect(r.get("vault")?.credentialSource).toBe("command (op)")
  })

  test("a session context without passwordEnv and no prompt hook fails clearly, without needing network", async () => {
    const withSession = configSchema.parse({
      contexts: [
        {
          name: "legacy",
          server: "https://argocd-legacy.example.com",
          credentials: { type: "session", username: "admin" },
        },
      ],
    })
    const r = new ContextRegistry(withSession, { demo: false, readOnlyFlag: false, env: {} })
    const error = await r
      .dataSource("legacy")
      .getVersion()
      .catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("authentication")
    expect((error as ArgoApiError).message).toContain("legacy")
  })
})

describe("read-only guard (application layer)", () => {
  const r = new ContextRegistry(config, { demo: false, readOnlyFlag: false, env: {} })
  test("blocks read-only and missing contexts", () => {
    expect(() => assertWritable(r.get("prod"), "Sync")).toThrow(ArgoApiError)
    expect(() => assertWritable(undefined, "Sync")).toThrow(ArgoApiError)
    expect(() => assertWritable(r.get("dev"), "Sync")).not.toThrow()
    expect(canMutate(r.get("prod"))).toBe(false)
  })
})

describe("polling", () => {
  test("backs off exponentially and caps", () => {
    expect(pollInterval(15_000, 0, null)).toBe(15_000)
    expect(pollInterval(15_000, 1, new ArgoApiError("network", "x"))).toBe(30_000)
    expect(pollInterval(15_000, 2, new ArgoApiError("network", "x"))).toBe(60_000)
    expect(pollInterval(15_000, 20, new ArgoApiError("network", "x"))).toBe(MAX_BACKOFF_MS)
    // Non-retryable errors wait at least a minute.
    expect(pollInterval(5_000, 1, new ArgoApiError("authentication", "x"))).toBe(60_000)
  })

  test("connection status reflects loading, errors and stale data", () => {
    const base = { error: null, dataUpdatedAt: 0, failureCount: 0, isFetching: false }
    expect(connectionStatus({ ...base, status: "pending" }, 15_000).state).toBe("connecting")
    const now = 1_000_000
    expect(
      connectionStatus({ ...base, status: "success", dataUpdatedAt: now - 1000, data: [] }, 15_000, now),
    ).toMatchObject({
      state: "connected",
      stale: false,
    })
    expect(
      connectionStatus({ ...base, status: "success", dataUpdatedAt: now - 60_000, data: [] }, 15_000, now)
        .stale,
    ).toBe(true)
    const net = connectionStatus(
      { ...base, status: "error", error: new ArgoApiError("network", "down"), failureCount: 1, data: [] },
      15_000,
      now,
    )
    expect(net).toMatchObject({ state: "reconnecting", stale: true })
    expect(net.nextRetryMs).toBe(30_000)
    const auth = connectionStatus(
      { ...base, status: "error", error: new ArgoApiError("authentication", "no") },
      15_000,
      now,
    )
    expect(auth.state).toBe("error")
  })

  test("query keys are namespaced by context", () => {
    expect(queryKeys.applications("a")).not.toEqual(queryKeys.applications("b"))
    expect(queryKeys.applications("a").slice(0, 2)).toEqual([...queryKeys.context("a")])
  })
})

describe("app store", () => {
  test("switching context resets per-context navigation", () => {
    const store = createAppStore({ contextName: "dev" })
    store.getState().openDetail({ key: "argocd/x", name: "x", namespace: "argocd" })
    store.getState().setCursor("argocd/x")
    store.getState().setContext("prod")
    expect(store.getState()).toMatchObject({
      contextName: "prod",
      screen: { name: "applications" },
      cursorKey: undefined,
    })
  })

  test("filter lifecycle and quick filters", () => {
    const store = createAppStore()
    const s = () => store.getState()
    s().startFilter()
    s().setFilterDraft(" graf ")
    s().commitFilter()
    expect(s()).toMatchObject({ inputMode: false, filterQuery: "graf" })
    s().cycleQuickFilter()
    expect(s().quickFilter).toBe("out-of-sync")
    s().clearFilter()
    expect(s()).toMatchObject({ filterQuery: "", quickFilter: "all" })
    s().cycleSort(-1)
    expect(s().sort.key).toBe("age")
  })
})

describe("misc", () => {
  test("CLI args", () => {
    expect(parseCliArgs(["--demo", "--theme", "nord"])).toMatchObject({ demo: true, theme: "nord" })
    expect(parseCliArgs(["-c", "prod", "--readonly"])).toMatchObject({ context: "prod", readonly: true })
    expect(() => parseCliArgs(["--token", "abc"])).toThrow(CliUsageError)
    expect(() => parseCliArgs(["--token=abc"])).toThrow(/shell history/)
    expect(() => parseCliArgs(["--bogus"])).toThrow(CliUsageError)
    expect(() => parseCliArgs(["--demo", "--server", "x"])).toThrow(CliUsageError)
  })

  test("web UI URLs", () => {
    expect(applicationWebUrl("https://argocd.example.com/", { name: "grafana", namespace: "argocd" })).toBe(
      "https://argocd.example.com/applications/argocd/grafana",
    )
  })

  test("capability detection", () => {
    expect(parseSemver("v3.6.3+abc")).toEqual([3, 6, 3])
    expect(detectCapabilities({ version: "v2.4.0" })).toMatchObject({
      appNamespace: false,
      multiSource: false,
    })
    expect(detectCapabilities({ version: "v2.6.1" })).toMatchObject({ appNamespace: true, multiSource: true })
    expect(detectCapabilities(undefined).appNamespace).toBe(true)
  })

  test("redaction", () => {
    expect(redact("Authorization: Bearer abc.def-123")).toBe("Authorization: Bearer [REDACTED]")
    expect(redact('{"token":"s3cr3t"}')).toBe('{"token":"[REDACTED]"}')
    expect(redact("cookie argocd.token=xyz; path=/")).toBe("cookie argocd.token=[REDACTED]; path=/")
    registerSecret("hunter2-secret")
    expect(redact("value hunter2-secret here")).toBe("value [REDACTED] here")
  })
})
