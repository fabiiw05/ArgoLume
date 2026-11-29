import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { ArgoApiError } from "../../src/api/errors.ts"
import { SessionLoginCredentialProvider } from "../../src/auth/session-login.ts"
import { configSchema } from "../../src/config/schema.ts"
import { ContextRegistry } from "../../src/runtime/contexts.ts"
import { startMockArgoCd } from "./mock-argocd-server.ts"

const TOKEN = "session-token-1234567890"
const USERNAME = "admin"
const PASSWORD = "correct-horse-battery-staple"

const server = startMockArgoCd({ token: TOKEN, sessionLogin: { username: USERNAME, password: PASSWORD } })
afterAll(() => server.stop())

beforeEach(() => {
  server.requests.length = 0
  Object.assign(server.state, { failNext: 0, failStatus: 503, delayMs: 0 })
})

describe("session login against a real HTTP round trip", () => {
  test("logs in once, then reuses the token for subsequent requests", async () => {
    let passwordCalls = 0
    const provider = new SessionLoginCredentialProvider({
      contextName: "prod",
      server: server.url,
      username: USERNAME,
      getPassword: async () => {
        passwordCalls++
        return PASSWORD
      },
    })
    expect(await provider.getToken()).toBe(TOKEN)
    const version = await provider.getToken()
    expect(version).toBe(TOKEN)
    expect(passwordCalls).toBe(1)

    const sessionRequests = server.requests.filter((r) => r.path === "/api/v1/session")
    expect(sessionRequests).toHaveLength(1)
  })

  test("a context configured for session login can fetch the version end to end", async () => {
    const config = configSchema.parse({
      contexts: [
        {
          name: "prod",
          server: server.url,
          credentials: { type: "session", username: USERNAME, passwordEnv: "ARGOLUME_IT_PASSWORD" },
        },
      ],
    })
    const r = new ContextRegistry(config, {
      demo: false,
      readOnlyFlag: false,
      env: { ARGOLUME_IT_PASSWORD: PASSWORD },
    })
    const version = await r.dataSource("prod").getVersion()
    expect(version.version).toContain("v3.6.3")
  })

  test("wrong password surfaces as a redacted authentication error", async () => {
    const provider = new SessionLoginCredentialProvider({
      contextName: "prod",
      server: server.url,
      username: USERNAME,
      getPassword: async () => "totally-wrong",
    })
    const error = await provider.getToken().catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("authentication")
    expect((error as Error).message).not.toContain("totally-wrong")
  })
})
