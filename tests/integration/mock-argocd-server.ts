import type {
  ApiApplication,
  ApiApplicationSet,
  ApiAppProject,
  ApiCluster,
  ApiRepository,
} from "../../src/api/schemas.ts"
import { generateApplications } from "../../src/mock/generator.ts"

export interface MockServerOptions {
  token: string
  apps?: ApiApplication[]
  version?: string
  /** When set, `POST /api/v1/session` issues `token` for this username/password. */
  sessionLogin?: { username: string; password: string }
  applicationSets?: ApiApplicationSet[]
  projects?: ApiAppProject[]
  clusters?: ApiCluster[]
  repositories?: ApiRepository[]
}

export interface RecordedRequest {
  method: string
  path: string
  search: string
  authorization: string | null
  body: unknown
}

/**
 * Minimal Argo CD API server for integration tests. Behavior can be changed
 * at runtime (fail next N requests, add latency) to exercise recovery paths.
 */
export function startMockArgoCd(options: MockServerOptions) {
  const apps = options.apps ?? generateApplications({ count: 25, seed: 3 })
  const requests: RecordedRequest[] = []
  const state: {
    failNext: number
    failStatus: number
    delayMs: number
    denyPaths: string[]
    /** Rejects the next N authenticated requests with 401, regardless of the bearer token given. */
    failAuthNext: number
  } = {
    failNext: 0,
    failStatus: 503,
    delayMs: 0,
    denyPaths: [],
    failAuthNext: 0,
  }

  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      const isMutation = req.method !== "GET" && req.method !== "HEAD"
      const bodyText = isMutation ? await req.text().catch(() => "") : ""
      let body: unknown
      try {
        body = bodyText ? JSON.parse(bodyText) : undefined
      } catch {
        body = bodyText
      }
      requests.push({
        method: req.method,
        path: url.pathname,
        search: url.search,
        authorization: req.headers.get("authorization"),
        body,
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
      if (url.pathname === "/api/v1/session" && req.method === "POST") {
        const creds = body as { username?: string; password?: string } | undefined
        if (
          options.sessionLogin &&
          creds?.username === options.sessionLogin.username &&
          creds?.password === options.sessionLogin.password
        ) {
          return Response.json({ token: options.token })
        }
        return Response.json(
          { error: "invalid session", code: 16, message: "invalid username or password" },
          { status: 401 },
        )
      }
      if (state.failAuthNext > 0) {
        state.failAuthNext--
        return Response.json(
          { error: "invalid session", code: 16, message: "invalid session: token signature is invalid" },
          { status: 401 },
        )
      }
      if (req.headers.get("authorization") !== `Bearer ${options.token}`) {
        return Response.json(
          { error: "invalid session", code: 16, message: "invalid session: token is invalid" },
          { status: 401 },
        )
      }
      if (state.denyPaths.includes(url.pathname)) {
        return Response.json(
          { error: "permission denied", code: 7, message: "permission denied: applications, get" },
          { status: 403 },
        )
      }
      if (url.pathname === "/api/v1/applicationsets" && req.method === "GET") {
        return Response.json({ items: options.applicationSets ?? [] })
      }
      if (url.pathname === "/api/v1/projects" && req.method === "GET") {
        return Response.json({ items: options.projects ?? [] })
      }
      if (url.pathname === "/api/v1/clusters" && req.method === "GET") {
        return Response.json({ items: options.clusters ?? [] })
      }
      if (url.pathname === "/api/v1/repositories" && req.method === "GET") {
        return Response.json({ items: options.repositories ?? [] })
      }
      if (url.pathname === "/api/v1/applications" && req.method === "GET") {
        const ns = url.searchParams.get("appNamespace")
        const projects = url.searchParams.getAll("projects")
        const items = apps
          .filter((a) => !ns || a.metadata.namespace === ns)
          .filter((a) => projects.length === 0 || projects.includes(a.spec?.project ?? ""))
        return Response.json({ metadata: { resourceVersion: "1" }, items })
      }
      const appMatch = /^\/api\/v1\/applications\/([^/]+)$/.exec(url.pathname)
      if (appMatch && req.method === "GET") {
        const name = decodeURIComponent(appMatch[1] ?? "")
        const app = apps.find((a) => a.metadata.name === name)
        if (!app)
          return Response.json(
            { code: 5, message: `applications.argoproj.io "${name}" not found` },
            { status: 404 },
          )
        return Response.json(app)
      }
      const syncMatch = /^\/api\/v1\/applications\/([^/]+)\/sync$/.exec(url.pathname)
      if (syncMatch && req.method === "POST") {
        const name = decodeURIComponent(syncMatch[1] ?? "")
        const app = apps.find((a) => a.metadata.name === name)
        if (!app) return Response.json({ code: 5, message: "not found" }, { status: 404 })
        return Response.json(app)
      }
      const rollbackMatch = /^\/api\/v1\/applications\/([^/]+)\/rollback$/.exec(url.pathname)
      if (rollbackMatch && req.method === "POST") {
        const name = decodeURIComponent(rollbackMatch[1] ?? "")
        const app = apps.find((a) => a.metadata.name === name)
        if (!app) return Response.json({ code: 5, message: "not found" }, { status: 404 })
        return Response.json(app)
      }
      const specMatch = /^\/api\/v1\/applications\/([^/]+)\/spec$/.exec(url.pathname)
      if (specMatch && req.method === "PUT") {
        const name = decodeURIComponent(specMatch[1] ?? "")
        const app = apps.find((a) => a.metadata.name === name)
        if (!app) return Response.json({ code: 5, message: "not found" }, { status: 404 })
        app.spec = body as ApiApplication["spec"]
        return Response.json(app.spec)
      }
      const treeMatch = /^\/api\/v1\/applications\/([^/]+)\/resource-tree$/.exec(url.pathname)
      if (treeMatch && req.method === "GET") {
        return Response.json({
          nodes: [
            { kind: "Deployment", name: "api", namespace: "ns", uid: "dep-1" },
            {
              kind: "ReplicaSet",
              name: "api-rs",
              namespace: "ns",
              uid: "rs-1",
              parentRefs: [{ kind: "Deployment", name: "api", namespace: "ns", uid: "dep-1" }],
            },
          ],
        })
      }
      const managedMatch = /^\/api\/v1\/applications\/([^/]+)\/managed-resources$/.exec(url.pathname)
      if (managedMatch && req.method === "GET") {
        // Shape of a current Argo CD: JSON states, no (removed) `diff` field.
        return Response.json({
          items: [
            {
              kind: "Secret",
              namespace: "ns",
              name: "secret",
              liveState: '{"kind":"Secret","data":{"password":"b2xk"}}',
              targetState: '{"kind":"Secret","data":{"password":"bmV3"}}',
              normalizedLiveState: '{"kind":"Secret","data":{"password":"b2xk"}}',
              predictedLiveState: '{"kind":"Secret","data":{"password":"bmV3"}}',
              modified: true,
            },
          ],
        })
      }
      const eventsMatch = /^\/api\/v1\/applications\/([^/]+)\/events$/.exec(url.pathname)
      if (eventsMatch && req.method === "GET") {
        return Response.json({ items: [{ type: "Normal", reason: "Scheduled", count: 1 }] })
      }
      const logsMatch = /^\/api\/v1\/applications\/([^/]+)\/logs$/.exec(url.pathname)
      if (logsMatch && req.method === "GET") {
        const lines = ['{"result":{"content":"log-line-1","podName":"api-0"}}\n']
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const encoder = new TextEncoder()
            for (const line of lines) {
              controller.enqueue(encoder.encode(line))
              await Bun.sleep(5)
            }
            if (url.searchParams.get("follow") === "true") {
              controller.enqueue(
                encoder.encode('{"result":{"content":"log-line-2","podName":"api-0","last":true}}\n'),
              )
            }
            controller.close()
          },
        })
        return new Response(stream, { status: 200, headers: { "content-type": "application/json" } })
      }
      if (url.pathname === "/api/v1/stream/applications" && req.method === "GET") {
        const ns = url.searchParams.get("appNamespace")
        const projects = url.searchParams.getAll("projects")
        const items = apps
          .filter((a) => !ns || a.metadata.namespace === ns)
          .filter((a) => projects.length === 0 || projects.includes(a.spec?.project ?? ""))
          .slice(0, 2)
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const encoder = new TextEncoder()
            for (const [i, item] of items.entries()) {
              controller.enqueue(
                encoder.encode(`${JSON.stringify({ result: { type: "MODIFIED", application: item } })}\n`),
              )
              if (i < items.length - 1) await Bun.sleep(5)
            }
            controller.close()
          },
        })
        return new Response(stream, { status: 200, headers: { "content-type": "application/json" } })
      }
      if (isMutation) return Response.json({ message: "mutations not expected in tests" }, { status: 418 })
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
