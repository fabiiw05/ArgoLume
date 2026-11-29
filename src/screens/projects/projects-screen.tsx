import { useRef, useState } from "react"
import type { Layout } from "../../components/layout/compute-layout.ts"
import { Panel } from "../../components/layout/panel.tsx"
import { errorLines, MessageBlock } from "../../components/status/message-block.tsx"
import { scrollWindow } from "../../components/table/columns.ts"
import { GenericTable } from "../../components/table/generic-table.tsx"
import { Line, type Segments } from "../../components/text/line.tsx"
import type { Project } from "../../domain/entities.ts"
import { useActions } from "../../hooks/services.tsx"
import { useKeyScope } from "../../hooks/use-keymap.tsx"
import { projectColumns } from "./columns.ts"

interface Props {
  layout: Layout
  width: number
  items: Project[] | undefined
  error: unknown
}

function destinationLabel(d: Project["destinations"][number]): string {
  return `${d.name || d.server || "-"} / ${d.namespace || "-"}`
}

/** Exported for tests. */
export function projectDetailLines(project: Project): Segments[] {
  const lines: Segments[] = [
    [{ text: project.name, bold: true }],
    [{ text: project.description || "no description", fg: "muted" }],
    [{ text: "" }],
    [{ text: `Destinations (${project.destinations.length})`, fg: "primary", bold: true }],
  ]
  if (project.destinations.length === 0) lines.push([{ text: "  none", fg: "muted" }])
  else for (const d of project.destinations) lines.push([{ text: `  ${destinationLabel(d)}` }])

  lines.push(
    [{ text: "" }],
    [{ text: `Source repositories (${project.sourceRepos.length})`, fg: "primary", bold: true }],
  )
  if (project.sourceRepos.length === 0) lines.push([{ text: "  none", fg: "muted" }])
  else for (const repo of project.sourceRepos) lines.push([{ text: `  ${repo}` }])

  lines.push([{ text: "" }], [{ text: `Roles (${project.roles.length})`, fg: "primary", bold: true }])
  if (project.roles.length === 0) lines.push([{ text: "  none", fg: "muted" }])
  else {
    for (const role of project.roles) {
      lines.push([
        { text: `  ${role.name}`, bold: true },
        { text: role.groups.length > 0 ? `  groups: ${role.groups.join(", ")}` : "", fg: "muted" },
      ])
      for (const policy of role.policies) lines.push([{ text: `    ${policy}`, fg: "secondary" }])
    }
  }
  return lines
}

export function ProjectsScreen({ layout, width, items, error }: Props) {
  const actions = useActions()
  const list = items ?? []
  const [cursor, setCursor] = useState(0)
  const safeCursor = list.length === 0 ? 0 : Math.min(cursor, list.length - 1)
  const selected = list[safeCursor]

  const rows = Math.max(1, layout.tableRows + 1)
  const offsetRef = useRef(0)
  offsetRef.current = scrollWindow(safeCursor, offsetRef.current, rows, list.length)

  const moveTo = (index: number) => setCursor(Math.max(0, Math.min(list.length - 1, index)))

  useKeyScope("entities", {
    moveDown: () => moveTo(safeCursor + 1),
    moveUp: () => moveTo(safeCursor - 1),
    top: () => moveTo(0),
    bottom: () => moveTo(list.length - 1),
    pageDown: () => moveTo(safeCursor + rows),
    pageUp: () => moveTo(safeCursor - rows),
    back: () => actions.back(),
  })

  const listWidth = layout.listWidth
  const innerWidth = listWidth - 2
  const panelHeight = layout.bodyHeight - layout.bottomPreviewHeight
  const columns = projectColumns()

  const body = (() => {
    if (!items && error) return <MessageBlock lines={errorLines(error)} width={innerWidth} />
    if (!items)
      return <MessageBlock lines={[[{ text: "  Loading Projects…", fg: "muted" }]]} width={innerWidth} />
    if (list.length === 0)
      return (
        <MessageBlock
          lines={[[{ text: "  No Projects in this context.", fg: "muted" }]]}
          width={innerWidth}
        />
      )
    return (
      <GenericTable
        items={list}
        columns={columns}
        width={innerWidth}
        rows={rows}
        offset={offsetRef.current}
        cursor={safeCursor}
        rowKey={(p) => p.name}
      />
    )
  })()

  return (
    <box flexDirection="column" width={width} height={layout.bodyHeight}>
      <box flexDirection="row" width={width} height={panelHeight}>
        <Panel title={`Projects (${list.length})`} width={listWidth} height={panelHeight} focused>
          {body}
        </Panel>
        {layout.previewMode === "side" ? (
          <Panel title="Details" width={layout.previewWidth} height={panelHeight}>
            {selected ? (
              projectDetailLines(selected)
                .slice(0, panelHeight - 2)
                // biome-ignore lint/suspicious/noArrayIndexKey: positional lines
                .map((segments, i) => <Line key={i} segments={segments} width={layout.previewWidth - 2} />)
            ) : (
              <Line
                segments={[{ text: "No project selected", fg: "muted" }]}
                width={layout.previewWidth - 2}
              />
            )}
          </Panel>
        ) : null}
      </box>
    </box>
  )
}
