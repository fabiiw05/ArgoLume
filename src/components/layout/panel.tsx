import type { ReactNode } from "react"
import { useTheme } from "../../hooks/services.tsx"

export const ASCII_BORDER = {
  topLeft: "+",
  topRight: "+",
  bottomLeft: "+",
  bottomRight: "+",
  horizontal: "-",
  vertical: "|",
  topT: "+",
  bottomT: "+",
  leftT: "+",
  rightT: "+",
  cross: "+",
}

interface PanelProps {
  title?: string
  bottomTitle?: string
  width: number | "100%"
  height: number
  focused?: boolean
  children: ReactNode
}

/** Bordered container that follows the active theme and ASCII mode. */
export function Panel({ title, bottomTitle, width, height, focused, children }: PanelProps) {
  const { colors, ascii } = useTheme()
  return (
    <box
      width={width}
      height={height}
      flexDirection="column"
      border
      borderStyle="rounded"
      {...(ascii ? { customBorderChars: ASCII_BORDER } : {})}
      borderColor={focused ? colors.borderFocused : colors.border}
      backgroundColor={colors.background}
      title={title ? ` ${title} ` : undefined}
      titleAlignment="left"
      bottomTitle={bottomTitle ? ` ${bottomTitle} ` : undefined}
      bottomTitleAlignment="right"
    >
      {children}
    </box>
  )
}
