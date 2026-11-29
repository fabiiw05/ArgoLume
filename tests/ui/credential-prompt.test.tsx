import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { renderApp } from "../helpers/render-app.tsx"
import { startMockArgoCd } from "../integration/mock-argocd-server.ts"

const TOKEN = "session-token-1234567890"
const USERNAME = "admin"
const PASSWORD = "correct-horse-battery-staple"

const server = startMockArgoCd({ token: TOKEN, sessionLogin: { username: USERNAME, password: PASSWORD } })
afterAll(() => server.stop())

beforeEach(() => {
  server.requests.length = 0
})

function sessionConfig() {
  return {
    contexts: [
      {
        name: "prod",
        server: server.url,
        credentials: { type: "session" as const, username: USERNAME },
      },
    ],
  }
}

describe("session-login password prompt", () => {
  test("appears at startup, masks typing, authenticates and loads the screen", async () => {
    const app = await renderApp({ config: sessionConfig(), registry: { demo: false, env: {} } })

    await app.waitForText("Sign In")
    expect(app.frame()).toContain(`session login as "${USERNAME}"`)

    await app.type(PASSWORD)
    const typedFrame = app.frame()
    expect(typedFrame).not.toContain(PASSWORD)
    expect(typedFrame).not.toContain(PASSWORD.slice(0, 6))
    // Dots, not nothing: confirms keystrokes are registering without revealing them.
    expect(typedFrame).toContain("•".repeat(PASSWORD.length))

    await app.press("RETURN")
    await app.waitForText("Applications 25")
    expect(app.frame()).not.toContain(PASSWORD)

    const loginRequests = server.requests.filter((r) => r.path === "/api/v1/session")
    expect(loginRequests.length).toBeGreaterThan(0)
    for (const r of loginRequests) expect(r.body).toEqual({ username: USERNAME, password: PASSWORD })

    await app.destroy()
  })

  test("Esc cancels without authenticating, and Ctrl+R retries", async () => {
    const app = await renderApp({ config: sessionConfig(), registry: { demo: false, env: {} } })

    await app.waitForText("Sign In")
    await app.type("wrong-but-irrelevant")
    await app.press("ESCAPE")

    await app.waitForText("Authentication cancelled")
    expect(app.frame()).not.toContain("wrong-but-irrelevant")
    expect(app.frame()).toContain("Ctrl+R")
    // No tight retry loop: the server never saw a login attempt for the cancelled prompt.
    expect(server.requests.filter((r) => r.path === "/api/v1/session")).toHaveLength(0)

    await app.press("r", { ctrl: true })
    await app.waitForText("Sign In")

    await app.type(PASSWORD)
    await app.press("RETURN")
    await app.waitForText("Applications 25")

    await app.destroy()
  })

  test("a wrong password reports the server's rejection and allows a retry", async () => {
    const app = await renderApp({ config: sessionConfig(), registry: { demo: false, env: {} } })

    await app.waitForText("Sign In")
    await app.type("definitely-the-wrong-password")
    await app.press("RETURN")

    await app.waitForText("Authentication error")
    expect(app.frame()).not.toContain("definitely-the-wrong-password")

    await app.press("r", { ctrl: true })
    await app.waitForText("Sign In")
    await app.type(PASSWORD)
    await app.press("RETURN")
    await app.waitForText("Applications 25")

    await app.destroy()
  })
})
