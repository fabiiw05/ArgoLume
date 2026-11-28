/** Compact relative age: `45s`, `12m`, `5h`, `3d`, `2y`. */
export function formatAge(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "-"
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return "-"
  const s = Math.max(0, Math.floor((now - t) / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 365) return `${d}d`
  return `${Math.floor(d / 365)}y`
}

export function formatClock(ms: number | undefined): string {
  if (!ms) return "--:--:--"
  return new Date(ms).toLocaleTimeString("en-GB", { hour12: false })
}

export function formatTimestamp(iso: string | undefined): string {
  if (!iso) return "-"
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return iso
  return new Date(t)
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d+Z$/, "Z")
}
