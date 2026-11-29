import type { GenericColumn } from "../../components/table/generic-table.tsx"
import type { Segment } from "../../components/text/line.tsx"
import type { ApplicationSet } from "../../domain/entities.ts"

function conditionsCell(set: ApplicationSet): Segment {
  if (set.conditions.length === 0) return { text: "-", fg: "muted" }
  const problem = set.conditions.find((c) => c.type.toLowerCase().includes("error") && c.status === "True")
  if (problem) return { text: problem.message || problem.type, fg: "error" }
  return { text: "OK", fg: "success" }
}

export function applicationSetColumns(): GenericColumn<ApplicationSet>[] {
  return [
    {
      id: "name",
      title: "NAME",
      width: 18,
      flex: true,
      maxWidth: 40,
      priority: 0,
      cell: (s) => ({ text: s.name, bold: true }),
    },
    {
      id: "namespace",
      title: "NAMESPACE",
      width: 12,
      priority: 3,
      cell: (s) => ({ text: s.namespace || "-" }),
    },
    {
      id: "generators",
      title: "GENERATORS",
      width: 16,
      flex: true,
      maxWidth: 28,
      priority: 1,
      cell: (s) => ({ text: s.generatorKinds.join(", ") || "-", fg: "secondary" }),
    },
    {
      id: "apps",
      title: "APPS",
      width: 5,
      align: "right",
      priority: 0,
      cell: (s) => ({ text: String(s.applications.length) }),
    },
    {
      id: "conditions",
      title: "CONDITIONS",
      width: 20,
      flex: true,
      maxWidth: 40,
      priority: 2,
      cell: conditionsCell,
    },
  ]
}
