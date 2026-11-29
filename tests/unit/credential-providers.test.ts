import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ArgoApiError } from "../../src/api/errors.ts"
import { CommandCredentialProvider, type CommandResult } from "../../src/auth/credential-command.ts"
import { ArgocdCliCredentialProvider, EnvTokenProvider } from "../../src/auth/credentials.ts"
import { passwordFromEnv, SessionLoginCredentialProvider } from "../../src/auth/session-login.ts"
import { redact } from "../../src/utils/redact.ts"

const dir = mkdtempSync(join(tmpdir(), "argolume-credential-providers-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function writeFile(name: string, text: string): string {
  const file = join(dir, name)
  writeFileSync(file, text)
  return file
}

describe("ArgocdCliCredentialProvider", () => {
  const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig"

  test("reads the token for the configured CLI context", async () => {
    const file = writeFile(
      "ok.yaml",
      ["contexts:", "- name: prod", "  user: prod", "users:", `- auth-token: ${token}`, "  name: prod"].join(
        "\n",
      ),
    )
    const provider = new ArgocdCliCredentialProvider("prod", file)
    expect(await provider.getToken()).toBe(token)
    expect(provider.source).toContain("prod")
  })

  test("missing file surfaces as an authentication error naming the context, never the token", async () => {
    const provider = new ArgocdCliCredentialProvider("prod", join(dir, "nope.yaml"))
    let error: unknown
    try {
      await provider.getToken()
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("authentication")
    expect((error as ArgoApiError).message).toContain("prod")
  })

  test("malformed CLI config surfaces a clear error", async () => {
    const file = writeFile("broken.yaml", "contexts: [unterminated\n")
    const provider = new ArgocdCliCredentialProvider("prod", file)
    await expect(provider.getToken()).rejects.toThrow(/YAML/)
  })

  test("unknown context name surfaces a clear error", async () => {
    const file = writeFile("other.yaml", "contexts:\n- name: other\n  user: other\nusers:\n- name: other\n")
    const provider = new ArgocdCliCredentialProvider("prod", file)
    await expect(provider.getToken()).rejects.toThrow(/no context "prod"/)
  })

  test("never includes the token value in a thrown error message", async () => {
    const file = writeFile("mismatch.yaml", "contexts:\n- name: prod\n  user: ghost\nusers:\n- name: prod\n")
    const provider = new ArgocdCliCredentialProvider("prod", file)
    let message = ""
    try {
      await provider.getToken()
    } catch (e) {
      message = (e as Error).message
    }
    expect(message).not.toContain(token)
  })
})

describe("SessionLoginCredentialProvider", () => {
  function makeServer(opts: { expectedPassword: string; fail?: boolean }) {
    return Bun.serve({
      port: 0,
      async fetch(req) {
        const url = new URL(req.url)
        if (url.pathname !== "/api/v1/session" || req.method !== "POST") {
          return Response.json({ message: "not found" }, { status: 404 })
        }
        const body = (await req.json()) as { username: string; password: string }
        if (opts.fail || body.password !== opts.expectedPassword) {
          return Response.json({ message: "invalid username or password" }, { status: 401 })
        }
        const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString(
          "base64url",
        )
        return Response.json({ token: `eyJhbGciOiJIUzI1NiJ9.${payload}.sig` })
      },
    })
  }

  test("logs in and caches the token until it is invalidated", async () => {
    const server = makeServer({ expectedPassword: "s3cret-pw" })
    try {
      let calls = 0
      const provider = new SessionLoginCredentialProvider({
        contextName: "prod",
        server: server.url.toString(),
        username: "admin",
        getPassword: async () => {
          calls++
          return "s3cret-pw"
        },
      })
      const token1 = await provider.getToken()
      const token2 = await provider.getToken()
      expect(token1).toBe(token2)
      expect(calls).toBe(1)
      provider.invalidate()
      await provider.getToken()
      expect(calls).toBe(2)
    } finally {
      server.stop(true)
    }
  })

  test("wrong credentials surface an authentication error, never the password", async () => {
    const server = makeServer({ expectedPassword: "correct-pw" })
    try {
      const provider = new SessionLoginCredentialProvider({
        contextName: "prod",
        server: server.url.toString(),
        username: "admin",
        getPassword: async () => "wrong-pw",
      })
      let error: unknown
      try {
        await provider.getToken()
      } catch (e) {
        error = e
      }
      expect(error).toBeInstanceOf(ArgoApiError)
      expect((error as ArgoApiError).kind).toBe("authentication")
      expect(JSON.stringify(error)).not.toContain("wrong-pw")
      expect((error as Error).message).not.toContain("wrong-pw")
    } finally {
      server.stop(true)
    }
  })

  test("passwordFromEnv reads and registers the password, and errors clearly when unset", async () => {
    const getPassword = passwordFromEnv("ARGOLUME_TEST_PASSWORD", { ARGOLUME_TEST_PASSWORD: "env-pw-value" })
    expect(await getPassword()).toBe("env-pw-value")
    expect(redact(`leaked env-pw-value here`)).not.toContain("env-pw-value")

    const missing = passwordFromEnv("ARGOLUME_TEST_PASSWORD_UNSET", {})
    let error: unknown
    try {
      await missing()
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).message).toContain("ARGOLUME_TEST_PASSWORD_UNSET")
  })
})

describe("CommandCredentialProvider", () => {
  function runner(result: CommandResult) {
    return async () => result
  }

  test("runs the command once and caches the token", async () => {
    let calls = 0
    const provider = new CommandCredentialProvider(
      "prod",
      ["op", "read", "op://vault/argocd/token"],
      1000,
      async () => {
        calls++
        return { stdout: "  secret-token-value  \n", exitCode: 0, timedOut: false }
      },
    )
    expect(await provider.getToken()).toBe("secret-token-value")
    expect(await provider.getToken()).toBe("secret-token-value")
    expect(calls).toBe(1)
    provider.invalidate()
    await provider.getToken()
    expect(calls).toBe(2)
  })

  test("non-zero exit is a clear error naming the context and command, without the output", async () => {
    const provider = new CommandCredentialProvider(
      "prod",
      ["op", "read", "op://vault/argocd/token"],
      1000,
      runner({ stdout: "permission denied: vault locked", exitCode: 1, timedOut: false }),
    )
    let error: unknown
    try {
      await provider.getToken()
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as Error).message).toContain("prod")
    expect((error as Error).message).toContain("op")
    expect((error as Error).message).not.toContain("permission denied: vault locked")
  })

  test("empty output is a clear error, even with exit code 0", async () => {
    const provider = new CommandCredentialProvider(
      "prod",
      ["op", "read", "op://vault/argocd/token"],
      1000,
      runner({ stdout: "   ", exitCode: 0, timedOut: false }),
    )
    await expect(provider.getToken()).rejects.toThrow(/no output/)
  })

  test("a timeout is reported distinctly from an authentication failure", async () => {
    const provider = new CommandCredentialProvider(
      "prod",
      ["op", "read", "op://vault/argocd/token"],
      1000,
      runner({ stdout: "", exitCode: 0, timedOut: true }),
    )
    let error: unknown
    try {
      await provider.getToken()
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("timeout")
  })

  test("runs argv directly, never through a shell", async () => {
    let seenArgv: readonly string[] = []
    const provider = new CommandCredentialProvider(
      "prod",
      ["echo", "hello; rm -rf /tmp/should-not-run"],
      1000,
      async (argv) => {
        seenArgv = argv
        return { stdout: "token-value", exitCode: 0, timedOut: false }
      },
    )
    await provider.getToken()
    expect(seenArgv).toEqual(["echo", "hello; rm -rf /tmp/should-not-run"])
  })
})

describe("EnvTokenProvider (regression)", () => {
  test("still works for the plain env-var source", async () => {
    const provider = new EnvTokenProvider("MY_TOKEN", { MY_TOKEN: "plain-token" })
    expect(await provider.getToken()).toBe("plain-token")
  })
})
