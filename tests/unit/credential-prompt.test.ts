import { describe, expect, test } from "bun:test"
import { ArgoApiError } from "../../src/api/errors.ts"
import { createAppStore } from "../../src/stores/app-store.ts"

const SECRET_PASSWORD = "totally-secret-password-123"

describe("credential prompt state machine", () => {
  test("submitting resolves the waiter and closes the prompt", async () => {
    const store = createAppStore({ contextName: "prod" })
    const pending = store.getState().requestCredentialPassword("prod")
    expect(store.getState().credentialPrompt?.contextName).toBe("prod")

    store.getState().submitCredentialPassword(SECRET_PASSWORD)
    expect(await pending).toBe(SECRET_PASSWORD)
    expect(store.getState().credentialPrompt).toBeUndefined()
  })

  test("cancelling rejects the waiter with a cancellation error and closes the prompt", async () => {
    const store = createAppStore({ contextName: "prod" })
    const pending = store.getState().requestCredentialPassword("prod")

    store.getState().cancelCredentialPrompt()
    const error = await pending.catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("cancelled")
    expect((error as Error).message).toContain("prod")
    expect(store.getState().credentialPrompt).toBeUndefined()
  })

  test("cancelling or submitting with no prompt open is a no-op", () => {
    const store = createAppStore()
    expect(() => store.getState().cancelCredentialPrompt()).not.toThrow()
    expect(() => store.getState().submitCredentialPassword("x")).not.toThrow()
    expect(store.getState().credentialPrompt).toBeUndefined()
  })

  test("concurrent callers for the same context share one prompt and one result", async () => {
    const store = createAppStore({ contextName: "prod" })
    const a = store.getState().requestCredentialPassword("prod")
    const b = store.getState().requestCredentialPassword("prod")
    const c = store.getState().requestCredentialPassword("prod")

    // Exactly one prompt entry, not one per caller.
    expect(store.getState().credentialPrompt?.waiters).toHaveLength(3)

    store.getState().submitCredentialPassword(SECRET_PASSWORD)
    expect(await Promise.all([a, b, c])).toEqual([SECRET_PASSWORD, SECRET_PASSWORD, SECRET_PASSWORD])
  })

  test("a request for a different context replaces and cancels a stale prompt", async () => {
    const store = createAppStore({ contextName: "dev" })
    const stale = store.getState().requestCredentialPassword("dev")
    const fresh = store.getState().requestCredentialPassword("staging")

    expect(store.getState().credentialPrompt?.contextName).toBe("staging")
    const error = await stale.catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("cancelled")

    store.getState().submitCredentialPassword(SECRET_PASSWORD)
    expect(await fresh).toBe(SECRET_PASSWORD)
  })

  test("switching context rejects a pending prompt for the context left behind", async () => {
    const store = createAppStore({ contextName: "dev" })
    const pending = store.getState().requestCredentialPassword("dev")

    store.getState().setContext("staging")
    const error = await pending.catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("cancelled")
    expect(store.getState().credentialPrompt).toBeUndefined()
  })

  test("the password never appears anywhere in the store's own state", () => {
    const store = createAppStore({ contextName: "prod" })
    void store.getState().requestCredentialPassword("prod")
    store.getState().submitCredentialPassword(SECRET_PASSWORD)

    // Only functions (dropped by JSON.stringify) ever carried the password; by the time it's
    // submitted the prompt entry itself is gone too.
    const serialized = JSON.stringify(store.getState(), (_key, value) =>
      typeof value === "function" ? undefined : value,
    )
    expect(serialized).not.toContain(SECRET_PASSWORD)
    expect(store.getState().credentialPrompt).toBeUndefined()
  })

  test("the password never appears in the cancellation error's message or hint", async () => {
    const store = createAppStore({ contextName: "prod" })
    // A real caller would only ever reach cancelCredentialPrompt after getting this far with
    // some (wrong) password in hand; the store never sees it either way.
    const pending = store.getState().requestCredentialPassword("prod")
    store.getState().cancelCredentialPrompt()
    const error = (await pending.catch((e) => e)) as ArgoApiError
    expect(error.message).not.toContain(SECRET_PASSWORD)
    expect(error.hint ?? "").not.toContain(SECRET_PASSWORD)
  })
})
