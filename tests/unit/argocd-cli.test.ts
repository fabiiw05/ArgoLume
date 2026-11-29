import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  defaultArgocdCliConfigPath,
  readArgocdCliConfig,
  resolveArgocdCliCredential,
} from "../../src/config/argocd-cli.ts"
import { redact } from "../../src/utils/redact.ts"

const dir = mkdtempSync(join(tmpdir(), "argolume-argocd-cli-"))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.secret-payload.sig-part"

function writeConfig(name: string, text: string): string {
  const file = join(dir, name)
  writeFileSync(file, text)
  return file
}

describe("argocd CLI config", () => {
  test("defaults to ~/.config/argocd/config", () => {
    expect(defaultArgocdCliConfigPath()).toMatch(/\.config\/argocd\/config$/)
  })

  test("missing file throws a clear error without a path to the token", () => {
    const file = join(dir, "does-not-exist")
    expect(() => readArgocdCliConfig(file)).toThrow(/not found/)
  })

  test("malformed YAML throws a clear error", () => {
    const file = writeConfig("broken.yaml", "contexts: [unterminated\n")
    expect(() => readArgocdCliConfig(file)).toThrow(/not valid YAML/)
  })

  test("wrong shape (e.g. a list at the root) throws a clear error", () => {
    const file = writeConfig("wrong-shape.yaml", "- just\n- a\n- list\n")
    expect(() => readArgocdCliConfig(file)).toThrow(/unexpected shape/)
  })

  test("resolves a context's token through user and server", () => {
    const file = writeConfig(
      "config.yaml",
      [
        "contexts:",
        "- name: targo-dev",
        "  server: localhost:30080",
        "  user: targo-dev",
        "current-context: targo-dev",
        "servers:",
        "- server: localhost:30080",
        "  insecure: true",
        "  plain-text: true",
        "users:",
        `- auth-token: ${TOKEN}`,
        "  name: targo-dev",
      ].join("\n"),
    )
    const config = readArgocdCliConfig(file)
    const credential = resolveArgocdCliCredential(config, "targo-dev")
    expect(credential).toMatchObject({
      authToken: TOKEN,
      server: "localhost:30080",
      insecure: true,
      plainText: true,
    })
  })

  test("unknown context name resolves to undefined", () => {
    const file = writeConfig("known.yaml", "contexts:\n- name: known\n  user: known\nusers:\n- name: known\n")
    const config = readArgocdCliConfig(file)
    expect(resolveArgocdCliCredential(config, "missing")).toBeUndefined()
  })

  test("registers the token (even a non-JWT-shaped one) so it is masked everywhere", () => {
    const opaqueToken = "cli-opaque-secret-token-abcdef123456"
    const file = writeConfig(
      "secret.yaml",
      [
        "contexts:",
        "- name: ctx",
        "  user: ctx",
        "users:",
        `- auth-token: ${opaqueToken}`,
        "  name: ctx",
      ].join("\n"),
    )
    const config = readArgocdCliConfig(file)
    resolveArgocdCliCredential(config, "ctx")
    const message = `something went wrong near ${opaqueToken} while debugging`
    expect(redact(message)).not.toContain(opaqueToken)
  })
})
