import { healthSegment, operationSegment, syncSegment } from "../../components/status/status.ts"
import type { ColumnDef } from "../../components/table/columns.ts"
import type { Segment } from "../../components/text/line.tsx"
import { type Application, destinationCluster, displayRevision } from "../../domain/application.ts"
import type { SortKey } from "../../domain/filter.ts"
import type { IconSet } from "../../themes/icons.ts"
import { formatAge } from "../../utils/time.ts"

export type AppColumnId =
  | "name"
  | "project"
  | "health"
  | "sync"
  | "operation"
  | "cluster"
  | "namespace"
  | "revision"
  | "auto"
  | "lastSync"
  | "age"

export interface AppColumn extends ColumnDef<AppColumnId> {
  sortKey?: SortKey
  cell(app: Application, icons: IconSet, now: number): Segment
}

export function applicationColumns(options: { showNamespace: boolean }): AppColumn[] {
  const cols: AppColumn[] = [
    {
      id: "name",
      title: "NAME",
      width: 16,
      flex: true,
      maxWidth: 48,
      priority: 0,
      sortKey: "name",
      cell: (a) => ({ text: a.name, bold: true }),
    },
    {
      id: "health",
      title: "HEALTH",
      width: 13,
      priority: 0,
      sortKey: "health",
      cell: (a, i) => healthSegment(a, i),
    },
    { id: "sync", title: "SYNC", width: 11, priority: 0, sortKey: "sync", cell: (a, i) => syncSegment(a, i) },
    {
      id: "project",
      title: "PROJECT",
      width: 13,
      flex: true,
      maxWidth: 20,
      priority: 1,
      sortKey: "project",
      cell: (a) => ({ text: a.project, fg: "secondary" }),
    },
    { id: "operation", title: "OPERATION", width: 12, priority: 3, cell: (a, i) => operationSegment(a, i) },
    {
      id: "cluster",
      title: "CLUSTER",
      width: 14,
      flex: true,
      maxWidth: 24,
      priority: 4,
      sortKey: "cluster",
      cell: (a) => ({ text: destinationCluster(a) }),
    },
    {
      id: "namespace",
      title: "NAMESPACE",
      width: 14,
      flex: true,
      maxWidth: 28,
      priority: 2,
      sortKey: "namespace",
      cell: (a) => ({ text: a.destination.namespace ?? "-" }),
    },
    {
      id: "revision",
      title: "REVISION",
      width: 8,
      priority: 5,
      cell: (a) => ({ text: displayRevision(a), fg: "muted" }),
    },
    {
      id: "auto",
      title: "AUTO",
      width: 4,
      priority: 5,
      cell: (a, i) =>
        a.autoSync.enabled
          ? { text: i.autoSync === "A" ? "on" : `${i.autoSync} on`, fg: "info" }
          : { text: "off", fg: "muted" },
    },
    {
      id: "lastSync",
      title: "SYNCED",
      width: 6,
      priority: 6,
      align: "right",
      sortKey: "lastSync",
      cell: (a, _i, now) => ({ text: formatAge(a.lastSyncedAt, now), fg: "muted" }),
    },
    {
      id: "age",
      title: "AGE",
      width: 4,
      priority: 6,
      align: "right",
      sortKey: "age",
      cell: (a, _i, now) => ({ text: formatAge(a.createdAt, now), fg: "muted" }),
    },
  ]
  return options.showNamespace ? cols : cols.filter((c) => c.id !== "namespace")
}
