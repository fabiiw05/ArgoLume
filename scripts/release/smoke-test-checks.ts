/** `--version`/`--help` return before `createCliRenderer()` is ever called, so
 * they cannot catch a missing native OpenTUI library — only starting the TUI
 * can, which is what the `--demo` run is for. */
export function assertVersionOutput(output: string, expectedVersion: string): void {
  const line = output.trim()
  const expected = `argolume ${expectedVersion}`
  if (line !== expected) throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(line)}`)
}

export function assertStartupLog(log: string): void {
  if (!/ INFO argolume .* starting/.test(log)) throw new Error(`log is missing the startup line:\n${log}`)
  if (/ ERROR /.test(log)) throw new Error(`log contains an ERROR entry:\n${log}`)
}
