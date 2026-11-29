import type { GenericColumn } from "../../components/table/generic-table.tsx"
import type { Project } from "../../domain/entities.ts"

export function projectColumns(): GenericColumn<Project>[] {
  return [
    {
      id: "name",
      title: "NAME",
      width: 16,
      flex: true,
      maxWidth: 32,
      priority: 0,
      cell: (p) => ({ text: p.name, bold: true }),
    },
    {
      id: "description",
      title: "DESCRIPTION",
      width: 24,
      flex: true,
      maxWidth: 60,
      priority: 1,
      cell: (p) => ({ text: p.description || "-", fg: "secondary" }),
    },
    {
      id: "repos",
      title: "REPOS",
      width: 6,
      align: "right",
      priority: 2,
      cell: (p) => ({ text: String(p.sourceRepos.length) }),
    },
    {
      id: "destinations",
      title: "DESTINATIONS",
      width: 12,
      align: "right",
      priority: 2,
      cell: (p) => ({ text: String(p.destinations.length) }),
    },
    {
      id: "roles",
      title: "ROLES",
      width: 6,
      align: "right",
      priority: 3,
      cell: (p) => ({ text: String(p.roles.length) }),
    },
  ]
}
