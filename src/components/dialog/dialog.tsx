import type { ReactNode } from "react"
import { useTheme } from "../../hooks/services.tsx"
import { ASCII_BORDER } from "../layout/panel.tsx"
import { Line, type Segments } from "../text/line.tsx"

interface DialogProps {
  title: string
  hint?: string
  /** Terminal size, used to center the dialog. */
  screenWidth: number
  screenHeight: number
  width: number
  height: number
  children: ReactNode
}

/** Centered modal overlay. Keyboard input is routed to the `dialog` scope while open. */
export function Dialog({ title, hint, screenWidth, screenHeight, width, height, children }: DialogProps) {
  const { colors, ascii } = useTheme()
  const w = Math.min(width, screenWidth - 2)
  const h = Math.min(height, screenHeight - 2)
  return (
    <box
      position="absolute"
      left={Math.max(0, Math.floor((screenWidth - w) / 2))}
      top={Math.max(0, Math.floor((screenHeight - h) / 2))}
      width={w}
      height={h}
      zIndex={100}
      flexDirection="column"
      border
      borderStyle="rounded"
      {...(ascii ? { customBorderChars: ASCII_BORDER } : {})}
      borderColor={colors.borderFocused}
      backgroundColor={colors.surface}
      title={` ${title} `}
      bottomTitle={hint ? ` ${hint} ` : undefined}
      bottomTitleAlignment="right"
    >
      {children}
    </box>
  )
}

export interface ListItem {
  id: string
  label: Segments
}

/** Scrollable list with a cursor, rendered inside a dialog. */
export function DialogList({
  items,
  cursor,
  width,
  rows,
}: {
  items: ListItem[]
  cursor: number
  width: number
  rows: number
}) {
  const { icons } = useTheme()
  const offset = Math.max(0, Math.min(cursor - Math.floor(rows / 2), items.length - rows))
  return (
    <>
      {items.slice(offset, offset + rows).map((item, i) => {
        const selected = offset + i === cursor
        return (
          <Line
            key={item.id}
            segments={[
              { text: selected ? `${icons.cursor} ` : "  ", fg: "primary", bold: true },
              ...item.label,
            ]}
            width={width}
            bg={selected ? "selected" : undefined}
            fg={selected ? "selectedForeground" : "foreground"}
          />
        )
      })}
    </>
  )
}
