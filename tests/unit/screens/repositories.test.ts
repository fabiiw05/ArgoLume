import { describe, expect, test } from "bun:test"
import type { Repository } from "../../../src/domain/entities.ts"
import { repositoryColumns } from "../../../src/screens/repositories/columns.ts"
import { repositoryDetailLines } from "../../../src/screens/repositories/repositories-screen.tsx"

function repo(partial: Partial<Repository> = {}): Repository {
  return {
    repo: "https://charts.example.com",
    type: "helm",
    connectionStatus: "Successful",
    hasCredentials: false,
    ...partial,
  }
}

describe("repositoryColumns", () => {
  const [, , statusCol, credentialsCol] = repositoryColumns()

  test("the status column always shows the status as text", () => {
    expect(statusCol?.cell(repo({ connectionStatus: "Failed" })).text).toBe("Failed")
  })

  test("the credentials column never shows anything beyond configured/not configured", () => {
    expect(credentialsCol?.cell(repo({ hasCredentials: true })).text).toBe("configured")
    expect(credentialsCol?.cell(repo({ hasCredentials: false })).text).toBe("not configured")
  })
})

describe("repositoryDetailLines", () => {
  test("never includes anything beyond configured/not configured for credentials", () => {
    const withCreds = repositoryDetailLines(repo({ hasCredentials: true }))
    const text = withCreds.map((segs) => segs.map((seg) => seg.text).join("")).join("\n")
    expect(text).toContain("configured")
    expect(text).not.toMatch(/password|username|secret|token|key/i)
  })

  test("includes the connection message when present", () => {
    const text = repositoryDetailLines(repo({ connectionStatus: "Failed", connectionMessage: "auth failed" }))
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("auth failed")
  })
})
