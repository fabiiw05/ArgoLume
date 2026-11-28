import type { Application } from "../domain/application.ts"

/** Argo CD Web UI URL for an application (`/applications/<namespace>/<name>`). */
export function applicationWebUrl(baseUrl: string, app: Pick<Application, "name" | "namespace">): string {
  const base = baseUrl.replace(/\/+$/, "")
  const name = encodeURIComponent(app.name)
  return app.namespace
    ? `${base}/applications/${encodeURIComponent(app.namespace)}/${name}`
    : `${base}/applications/${name}`
}

/** Opens a URL with the platform's default handler. Only http(s) URLs are allowed. */
export async function openUrl(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) throw new Error(`Refusing to open non-HTTP URL: ${url}`)
  const command =
    process.platform === "darwin"
      ? ["open", url]
      : process.platform === "win32"
        ? ["cmd", "/c", "start", "", url]
        : ["xdg-open", url]
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "ignore", stdin: "ignore" })
  const code = await proc.exited
  if (code !== 0) throw new Error(`${command[0]} exited with code ${code}`)
}
