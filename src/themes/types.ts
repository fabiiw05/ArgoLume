/**
 * Semantic color tokens. UI components must only reference these tokens,
 * never raw color values.
 */
export const THEME_TOKENS = [
  "background",
  "foreground",
  "surface",
  "border",
  "borderFocused",
  "primary",
  "secondary",
  "muted",
  "selected",
  "selectedForeground",
  "success",
  "warning",
  "error",
  "info",
  "healthHealthy",
  "healthDegraded",
  "healthProgressing",
  "healthSuspended",
  "healthMissing",
  "healthUnknown",
  "syncSynced",
  "syncOutOfSync",
  "syncUnknown",
  "diffAdded",
  "diffRemoved",
  "production",
] as const

export type ThemeToken = (typeof THEME_TOKENS)[number]

export type ThemeColors = Record<ThemeToken, string>

export interface Theme {
  /** Stable identifier used in config (e.g. `tokyo-night`). */
  id: string
  /** Human readable name. */
  name: string
  appearance: "dark" | "light"
  colors: ThemeColors
}
