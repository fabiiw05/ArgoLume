import { connectionStatusSegment } from "../../components/status/status.ts"
import type { GenericColumn } from "../../components/table/generic-table.tsx"
import type { Repository } from "../../domain/entities.ts"

export function repositoryColumns(): GenericColumn<Repository>[] {
  return [
    {
      id: "repo",
      title: "REPO",
      width: 24,
      flex: true,
      maxWidth: 64,
      priority: 0,
      cell: (r) => ({ text: r.repo, bold: true }),
    },
    { id: "type", title: "TYPE", width: 6, priority: 1, cell: (r) => ({ text: r.type, fg: "secondary" }) },
    {
      id: "status",
      title: "STATUS",
      width: 10,
      priority: 0,
      cell: (r) => connectionStatusSegment(r.connectionStatus),
    },
    {
      id: "credentials",
      title: "CREDENTIALS",
      width: 15,
      priority: 2,
      cell: (r) =>
        r.hasCredentials ? { text: "configured", fg: "info" } : { text: "not configured", fg: "muted" },
    },
  ]
}
