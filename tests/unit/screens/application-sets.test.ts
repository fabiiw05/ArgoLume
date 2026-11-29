import { describe, expect, test } from "bun:test"
import type { ApplicationSet } from "../../../src/domain/entities.ts"
import { applicationSetDetailLines } from "../../../src/screens/application-sets/application-sets-screen.tsx"
import { applicationSetColumns } from "../../../src/screens/application-sets/columns.ts"

function set(partial: Partial<ApplicationSet> = {}): ApplicationSet {
  return {
    name: "platform-components",
    namespace: "argocd",
    generatorKinds: ["list"],
    applications: [],
    conditions: [],
    ...partial,
  }
}

describe("applicationSetColumns", () => {
  const [, , , appsCol, conditionsCol] = applicationSetColumns()

  test("the apps column counts owned applications", () => {
    const s = set({
      applications: [
        { name: "a", syncStatus: "Synced" },
        { name: "b", syncStatus: "Synced" },
      ],
    })
    expect(appsCol?.cell(s).text).toBe("2")
  })

  test("the conditions column reports OK when nothing is an error", () => {
    const s = set({ conditions: [{ type: "ResourcesUpToDate", status: "True" }] })
    const cell = conditionsCol?.cell(s)
    expect(cell?.text).toBe("OK")
    expect(cell?.fg).toBe("success")
  })

  test("the conditions column surfaces an error condition's message", () => {
    const s = set({ conditions: [{ type: "ErrorOccurred", status: "True", message: "template failed" }] })
    const cell = conditionsCol?.cell(s)
    expect(cell?.text).toBe("template failed")
    expect(cell?.fg).toBe("error")
  })

  test("the conditions column shows a dash when there are none", () => {
    expect(conditionsCol?.cell(set()).text).toBe("-")
  })
})

describe("applicationSetDetailLines", () => {
  test("lists every owned application with its health and sync status", () => {
    const s = set({
      applications: [
        { name: "cert-manager", syncStatus: "Synced", health: { status: "Healthy" } },
        { name: "falco", syncStatus: "OutOfSync" },
      ],
    })
    const text = applicationSetDetailLines(s)
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("cert-manager")
    expect(text).toContain("Healthy")
    expect(text).toContain("falco")
    expect(text).toContain("OutOfSync")
  })

  test("says 'none' when there are no owned applications or conditions", () => {
    const text = applicationSetDetailLines(set())
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("none")
  })
})
