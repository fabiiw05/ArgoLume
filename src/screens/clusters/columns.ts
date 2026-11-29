import { connectionStatusSegment } from "../../components/status/status.ts"
import type { GenericColumn } from "../../components/table/generic-table.tsx"
import type { Cluster } from "../../domain/entities.ts"

export function clusterColumns(): GenericColumn<Cluster>[] {
  return [
    {
      id: "name",
      title: "NAME",
      width: 16,
      flex: true,
      maxWidth: 28,
      priority: 0,
      cell: (c) => ({ text: c.name, bold: true }),
    },
    {
      id: "server",
      title: "SERVER",
      width: 24,
      flex: true,
      maxWidth: 52,
      priority: 1,
      cell: (c) => ({ text: c.server, fg: "secondary" }),
    },
    {
      id: "status",
      title: "STATUS",
      width: 10,
      priority: 0,
      cell: (c) => connectionStatusSegment(c.connectionStatus),
    },
    {
      id: "version",
      title: "VERSION",
      width: 9,
      priority: 2,
      cell: (c) => ({ text: c.serverVersion || "-", fg: "muted" }),
    },
    {
      id: "namespaces",
      title: "NAMESPACES",
      width: 11,
      align: "right",
      priority: 3,
      cell: (c) => ({ text: c.namespaces.length === 0 ? "all" : String(c.namespaces.length) }),
    },
  ]
}
