import { homedir } from "node:os"
import { join } from "node:path"

type Env = Record<string, string | undefined>

/** XDG Base Directory resolution with the spec's defaults. */
export function configDir(env: Env = process.env): string {
  if (env.ARGOLUME_CONFIG_DIR) return env.ARGOLUME_CONFIG_DIR
  const base = env.XDG_CONFIG_HOME?.startsWith("/") ? env.XDG_CONFIG_HOME : join(homedir(), ".config")
  return join(base, "argolume")
}

export function stateDir(env: Env = process.env): string {
  if (env.ARGOLUME_STATE_DIR) return env.ARGOLUME_STATE_DIR
  const base = env.XDG_STATE_HOME?.startsWith("/") ? env.XDG_STATE_HOME : join(homedir(), ".local", "state")
  return join(base, "argolume")
}

export interface ConfigPaths {
  dir: string
  config: string
  keybindings: string
  themes: string
  state: string
  log: string
}

export function resolvePaths(env: Env = process.env, overrideConfigFile?: string): ConfigPaths {
  const dir = configDir(env)
  const state = stateDir(env)
  return {
    dir,
    config: overrideConfigFile ?? join(dir, "config.yaml"),
    keybindings: join(dir, "keybindings.yaml"),
    themes: join(dir, "themes"),
    state: join(state, "state.json"),
    log: join(state, "argolume.log"),
  }
}
