export interface LayoutInput {
  width: number
  height: number
  showDashboard: boolean
  showPreview: boolean
}

export interface Layout {
  tooSmall: boolean
  /** Narrow terminal: hide secondary chrome and labels. */
  compact: boolean
  headerHeight: number
  dashboardHeight: number
  footerHeight: number
  bodyHeight: number
  previewMode: "side" | "bottom" | "none"
  listWidth: number
  previewWidth: number
  bottomPreviewHeight: number
  /** Number of visible data rows in the application table. */
  tableRows: number
}

export const MIN_WIDTH = 40
export const MIN_HEIGHT = 10
const SIDE_PREVIEW_MIN_WIDTH = 130
const BOTTOM_PREVIEW_MIN_BODY = 22
const BOTTOM_PREVIEW_HEIGHT = 5
/** Border (2) + filter line (1) + column header (1). */
const LIST_CHROME = 4

export function computeLayout(input: LayoutInput): Layout {
  const { width, height } = input
  const tooSmall = width < MIN_WIDTH || height < MIN_HEIGHT
  const compact = width < 80
  const headerHeight = 1
  const dashboardHeight = input.showDashboard && height >= 16 ? 1 : 0
  const footerHeight = 1
  const bodyHeight = Math.max(0, height - headerHeight - dashboardHeight - footerHeight)

  let previewMode: Layout["previewMode"] = "none"
  if (input.showPreview && width >= SIDE_PREVIEW_MIN_WIDTH) previewMode = "side"
  else if (input.showPreview && bodyHeight >= BOTTOM_PREVIEW_MIN_BODY) previewMode = "bottom"

  const previewWidth = previewMode === "side" ? Math.min(72, Math.max(44, Math.floor(width * 0.36))) : 0
  const listWidth = width - previewWidth
  const bottomPreviewHeight = previewMode === "bottom" ? BOTTOM_PREVIEW_HEIGHT : 0
  const tableRows = Math.max(1, bodyHeight - bottomPreviewHeight - LIST_CHROME)

  return {
    tooSmall,
    compact,
    headerHeight,
    dashboardHeight,
    footerHeight,
    bodyHeight,
    previewMode,
    listWidth,
    previewWidth,
    bottomPreviewHeight,
    tableRows,
  }
}
