import { describe, expect, mock, test } from "bun:test"
import { z } from "zod"
import { ArgoHttpClient } from "../../../src/api/client.ts"
import { ArgoApiError } from "../../../src/api/errors.ts"
import { EnvTokenProvider } from "../../../src/auth/credentials.ts"

const TOKEN = "stream-token-1234567890"

function streamResponse(
  chunks: (string | { delayMs: number })[],
  init: { status?: number; ok?: boolean } = {},
): Response {
  const status = init.status ?? 200
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const chunk of chunks) {
        if (typeof chunk === "string") {
          controller.enqueue(encoder.encode(chunk))
        } else {
          await Bun.sleep(chunk.delayMs)
        }
      }
      controller.close()
    },
  })
  return new Response(body, { status })
}

function makeClient(
  respond: (url: string, init: RequestInit) => Response | Promise<Response>,
  overrides: Partial<ConstructorParameters<typeof ArgoHttpClient>[0]> = {},
) {
  const fetchMock = mock(async (url: string, init: RequestInit) => respond(url, init))
  const client = new ArgoHttpClient({
    contextName: "test",
    server: "https://argocd.example.com/",
    credentials: new EnvTokenProvider("TEST_TOKEN", { TEST_TOKEN: TOKEN }),
    readOnly: false,
    fetch: fetchMock as unknown as typeof fetch,
    ...overrides,
  })
  return { client, fetchMock }
}

const logSchema = z.looseObject({ content: z.string().optional() })

async function collect<T>(gen: AsyncGenerator<T>): Promise<T[]> {
  const out: T[] = []
  for await (const item of gen) out.push(item)
  return out
}

describe("ArgoHttpClient.stream", () => {
  test("parses NDJSON lines split arbitrarily across chunks", async () => {
    const { client } = makeClient(() =>
      streamResponse([
        '{"result":{"content":"line-on',
        'e"}}\n{"result":{"content":"line-two"}}\n{"result":',
        '{"content":"line-three"}}\n',
      ]),
    )
    const lines = await collect(client.stream("GET", "/api/v1/applications/x/logs", { schema: logSchema }))
    expect(lines.map((l) => l.content)).toEqual(["line-one", "line-two", "line-three"])
  })

  test("skips blank lines and parses a trailing line without a final newline", async () => {
    const { client } = makeClient(() =>
      streamResponse(['{"result":{"content":"a"}}\n\n', '{"result":{"content":"b"}}']),
    )
    const lines = await collect(client.stream("GET", "/api/v1/applications/x/logs", { schema: logSchema }))
    expect(lines.map((l) => l.content)).toEqual(["a", "b"])
  })

  test("maps an in-band grpc-gateway error to ArgoApiError", async () => {
    const { client } = makeClient(() =>
      streamResponse([
        '{"result":{"content":"a"}}\n',
        '{"error":{"code":16,"message":"invalid session: token is invalid"}}\n',
      ]),
    )
    const gen = client.stream("GET", "/api/v1/applications/x/logs", { schema: logSchema })
    const error = await collect(gen).catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("authentication")
  })

  test("maps non-OK responses the same way request() does", async () => {
    const { client } = makeClient(() => new Response("not found", { status: 404 }))
    const error = await collect(
      client.stream("GET", "/api/v1/applications/x/logs", { schema: logSchema }),
    ).catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("not-found")
  })

  test("stops promptly when the caller's signal aborts mid-stream", async () => {
    const controller = new AbortController()
    const { client } = makeClient(() =>
      streamResponse(['{"result":{"content":"a"}}\n', { delayMs: 500 }, '{"result":{"content":"b"}}\n']),
    )
    const gen = client.stream("GET", "/api/v1/applications/x/logs", {
      schema: logSchema,
      signal: controller.signal,
    })
    const seen: unknown[] = []
    const pending = (async () => {
      try {
        for await (const item of gen) seen.push(item)
      } catch (error) {
        return error
      }
    })()
    await Bun.sleep(20)
    controller.abort()
    const result = await pending
    expect(seen).toHaveLength(1)
    expect(result).toBeInstanceOf(ArgoApiError)
    expect((result as ArgoApiError).kind).toBe("cancelled")
  })

  test("the timeout only bounds waiting for headers; a slow follow body is not killed by it", async () => {
    const { client } = makeClient(
      () => streamResponse([{ delayMs: 60 }, '{"result":{"content":"late-but-fine"}}\n']),
      { timeoutMs: 20 },
    )
    const lines = await collect(client.stream("GET", "/api/v1/applications/x/logs", { schema: logSchema }))
    expect(lines.map((l) => l.content)).toEqual(["late-but-fine"])
  })

  test("still times out when the server never sends headers", async () => {
    const { client } = makeClient(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
        }),
      { timeoutMs: 20 },
    )
    const error = await collect(
      client.stream("GET", "/api/v1/applications/x/logs", { schema: logSchema }),
    ).catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("timeout")
  })
})

describe("read-only enforcement in stream()", () => {
  test("blocks a mutating stream before any network I/O", async () => {
    const { client, fetchMock } = makeClient(() => streamResponse(['{"result":{}}\n']), { readOnly: true })
    const error = await collect(
      client.stream("POST", "/api/v1/applications/x/logs", { schema: logSchema }),
    ).catch((e) => e)
    expect(error).toBeInstanceOf(ArgoApiError)
    expect((error as ArgoApiError).kind).toBe("read-only")
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
