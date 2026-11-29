import { describe, expect, test } from "bun:test"
import type { Project } from "../../../src/domain/entities.ts"
import { projectColumns } from "../../../src/screens/projects/columns.ts"
import { projectDetailLines } from "../../../src/screens/projects/projects-screen.tsx"

function project(partial: Partial<Project> = {}): Project {
  return {
    name: "payments",
    description: "Payments applications",
    sourceRepos: [],
    destinations: [],
    roles: [],
    ...partial,
  }
}

describe("projectColumns", () => {
  const [, , reposCol, destinationsCol, rolesCol] = projectColumns()

  test("counts repos, destinations and roles", () => {
    const p = project({
      sourceRepos: ["https://x", "https://y"],
      destinations: [{ name: "dev-east-1", namespace: "*" }],
      roles: [{ name: "readonly", policies: [], groups: [] }],
    })
    expect(reposCol?.cell(p).text).toBe("2")
    expect(destinationsCol?.cell(p).text).toBe("1")
    expect(rolesCol?.cell(p).text).toBe("1")
  })
})

describe("projectDetailLines", () => {
  test("shows destinations, source repos and role policies", () => {
    const p = project({
      sourceRepos: ["https://github.com/example-org/payments-gitops.git"],
      destinations: [{ name: "dev-east-1", namespace: "*" }],
      roles: [
        {
          name: "readonly",
          groups: ["payments-viewers"],
          policies: ["p, proj:payments:readonly, applications, get, payments/*, allow"],
        },
      ],
    })
    const text = projectDetailLines(p)
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("dev-east-1")
    expect(text).toContain("https://github.com/example-org/payments-gitops.git")
    expect(text).toContain("readonly")
    expect(text).toContain("payments-viewers")
    expect(text).toContain("p, proj:payments:readonly, applications, get, payments/*, allow")
  })

  test("says 'none' for empty collections", () => {
    const text = projectDetailLines(project())
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("none")
  })
})
