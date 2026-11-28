import type { ApiApplication } from "../../src/api/schemas.ts"
import { generateApplications } from "../../src/mock/generator.ts"

export interface MockServerOptions {
  token: string
  apps?: ApiApplication[]
  version?: string
}

export interface RecordedRequest {
  method: string
  path: string
  search: string
  authorization: string | null
}

/**
 * Minimal Argo CD API server for integration tests. Behavior can be changed
 * at runtime (fail next N requests, add latency) to exercise recovery paths.
 */
export function startMockArgoCd(options: MockServerOptions) {
  const apps = options.apps ?? generateApplications({ count: 25, seed: 3 })
  const requests: RecordedRequest[] = []
  const state = { failNext: 0, failStatus: 503, delayMs: 0 }

  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      requests.push({
        method: req.method,
        path: url.pathname,
        search: url.search,
        authorization: req.headers.get("authorization"),
      })
      if (state.delayMs > 0) await Bun.sleep(state.delayMs)
      if (state.failNext > 0) {
        state.failNext--
        return Response.json(
          { error: "unavailable", code: 14, message: "service unavailable" },
          { status: state.failStatus },
        )
      }
      if (url.pathname === "/api/version")
        return Response.json({ Version: options.version ?? "v3.6.3+abcdef" })
      if (req.headers.get("authorization") !== `Bearer ${options.token}`) {
        return Response.json(
          { error: "invalid session", code: 16, message: "invalid session: token is invalid" },
          { status: 401 },
        )
      }
      if (req.method !== "GET")
        return Response.json({ message: "mutations not expected in tests" }, { status: 418 })
      if (url.pathname === "/api/v1/applications") {
        const ns = url.searchParams.get("appNamespace")
        const projects = url.searchParams.getAll("projects")
        const items = apps
          .filter((a) => !ns || a.metadata.namespace === ns)
          .filter((a) => projects.length === 0 || projects.includes(a.spec?.project ?? ""))
        return Response.json({ metadata: { resourceVersion: "1" }, items })
      }
      const match = /^\/api\/v1\/applications\/([^/]+)$/.exec(url.pathname)
      if (match) {
        const name = decodeURIComponent(match[1] ?? "")
        const app = apps.find((a) => a.metadata.name === name)
        if (!app)
          return Response.json(
            { code: 5, message: `applications.argoproj.io "${name}" not found` },
            { status: 404 },
          )
        return Response.json(app)
      }
      return Response.json({ message: "not found" }, { status: 404 })
    },
  })

  return {
    url: `http://localhost:${server.port}`,
    requests,
    state,
    apps,
    stop: () => server.stop(true),
  }
}
