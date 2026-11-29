import { describe, expect, test } from "bun:test"
import type { Cluster } from "../../../src/domain/entities.ts"
import { clusterDetailLines } from "../../../src/screens/clusters/clusters-screen.tsx"
import { clusterColumns } from "../../../src/screens/clusters/columns.ts"

function cluster(partial: Partial<Cluster> = {}): Cluster {
  return {
    server: "https://dev-east-1.eks.example.com",
    name: "dev-east-1",
    connectionStatus: "Successful",
    namespaces: [],
    ...partial,
  }
}

describe("clusterColumns", () => {
  const [, , statusCol, versionCol, namespacesCol] = clusterColumns()

  test("the status column always shows the status as text, never color alone", () => {
    expect(statusCol?.cell(cluster({ connectionStatus: "Failed" })).text).toBe("Failed")
    expect(statusCol?.cell(cluster({ connectionStatus: "Successful" })).text).toBe("Successful")
  })

  test("the version column falls back to a dash", () => {
    expect(versionCol?.cell(cluster()).text).toBe("-")
    expect(versionCol?.cell(cluster({ serverVersion: "1.28" })).text).toBe("1.28")
  })

  test("the namespaces column shows 'all' for a cluster-scoped cluster, a count otherwise", () => {
    expect(namespacesCol?.cell(cluster({ namespaces: [] })).text).toBe("all")
    expect(namespacesCol?.cell(cluster({ namespaces: ["a", "b"] })).text).toBe("2")
  })
})

describe("clusterDetailLines", () => {
  test("includes the failure message for a failed connection", () => {
    const c = cluster({ connectionStatus: "Failed", connectionMessage: "dial tcp: i/o timeout" })
    const text = clusterDetailLines(c)
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("Failed")
    expect(text).toContain("dial tcp: i/o timeout")
  })

  test("lists every namespace a scoped cluster is restricted to", () => {
    const c = cluster({ namespaces: ["payments", "checkout"] })
    const text = clusterDetailLines(c)
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("payments")
    expect(text).toContain("checkout")
  })

  test("a cluster-wide cluster says so instead of listing namespaces", () => {
    const text = clusterDetailLines(cluster({ namespaces: [] }))
      .map((segs) => segs.map((seg) => seg.text).join(""))
      .join("\n")
    expect(text).toContain("all namespaces")
  })
})
