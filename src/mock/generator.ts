import type {
  ApiApplication,
  ApiApplicationResourceStatus,
  ApiEvent,
  ApiResourceDiff,
  ApiResourceNode,
} from "../api/schemas.ts"

/** Deterministic PRNG (mulberry32) so demo data and tests are reproducible. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COMPONENTS: {
  name: string
  project: string
  namespace: string
  kind: "helm" | "kustomize" | "directory" | "plugin" | "multi"
}[] = [
  { name: "grafana", project: "observability", namespace: "grafana", kind: "helm" },
  { name: "mimir", project: "observability", namespace: "mimir", kind: "helm" },
  { name: "loki", project: "observability", namespace: "loki", kind: "helm" },
  { name: "tempo", project: "observability", namespace: "tempo", kind: "helm" },
  { name: "alloy", project: "observability", namespace: "alloy", kind: "multi" },
  { name: "cert-manager", project: "platform", namespace: "cert-manager", kind: "helm" },
  { name: "external-dns", project: "platform", namespace: "external-dns", kind: "helm" },
  { name: "ingress-nginx", project: "platform", namespace: "ingress-nginx", kind: "helm" },
  { name: "external-secrets", project: "platform", namespace: "external-secrets", kind: "helm" },
  { name: "kyverno", project: "security", namespace: "kyverno", kind: "helm" },
  { name: "falco", project: "security", namespace: "falco", kind: "helm" },
  { name: "argo-rollouts", project: "platform", namespace: "argo-rollouts", kind: "kustomize" },
  { name: "payments-api", project: "payments", namespace: "payments", kind: "kustomize" },
  { name: "checkout-web", project: "commerce", namespace: "checkout", kind: "kustomize" },
  { name: "catalog-service", project: "commerce", namespace: "catalog", kind: "kustomize" },
  { name: "search-indexer", project: "commerce", namespace: "search", kind: "directory" },
  { name: "notification-worker", project: "messaging", namespace: "notifications", kind: "directory" },
  { name: "feature-flags", project: "platform", namespace: "flags", kind: "plugin" },
  { name: "identity-provider", project: "security", namespace: "identity", kind: "helm" },
  {
    name: "very-long-application-name-for-layout-testing-purposes",
    project: "sandbox",
    namespace: "a-namespace-with-an-unusually-long-name",
    kind: "directory",
  },
]

const HEALTH_WEIGHTS: [string, number][] = [
  ["Healthy", 0.78],
  ["Progressing", 0.07],
  ["Degraded", 0.06],
  ["Suspended", 0.03],
  ["Missing", 0.03],
  ["Unknown", 0.03],
]

function pickWeighted(rng: () => number, weights: [string, number][]): string {
  let r = rng()
  for (const [value, w] of weights) {
    r -= w
    if (r <= 0) return value
  }
  return weights[0]?.[0] ?? ""
}

function sha(rng: () => number): string {
  let out = ""
  for (let i = 0; i < 40; i++) out += Math.floor(rng() * 16).toString(16)
  return out
}

export interface GenerateOptions {
  count: number
  seed?: number
  environment?: string
  /** Reference "now" for timestamps. */
  now?: number
  clusters?: string[]
}

/** Generates realistic Argo CD API Application objects. */
export function generateApplications(options: GenerateOptions): ApiApplication[] {
  const rng = createRng(options.seed ?? 42)
  const env = options.environment ?? "dev"
  const now = options.now ?? Date.UTC(2026, 10, 27, 9, 0, 0)
  const clusters = options.clusters ?? ["in-cluster", `${env}-east-1`, `${env}-west-2`]
  const apps: ApiApplication[] = []

  for (let i = 0; i < options.count; i++) {
    const c = COMPONENTS[i % COMPONENTS.length] as (typeof COMPONENTS)[number]
    const round = Math.floor(i / COMPONENTS.length)
    const name = round === 0 ? c.name : `${c.name}-${round}`
    const health = pickWeighted(rng, HEALTH_WEIGHTS)
    const outOfSync = rng() < 0.12 || health === "Missing"
    const sync = health === "Unknown" && rng() < 0.5 ? "Unknown" : outOfSync ? "OutOfSync" : "Synced"
    const revision = sha(rng)
    const created = now - Math.floor(rng() * 400) * 86_400_000 - Math.floor(rng() * 86_400_000)
    const lastSync = now - Math.floor(rng() * 72 * 3_600_000)
    const failed = rng() < 0.04
    const running = !failed && health === "Progressing" && rng() < 0.5
    const cluster = clusters[Math.floor(rng() * clusters.length)] ?? "in-cluster"
    const automated = rng() < 0.7
    const repoURL = `https://github.com/example-org/${c.project}-gitops.git`

    const helmSource = {
      repoURL: `https://charts.example.com/${c.name}`,
      chart: c.name,
      targetRevision: `${1 + Math.floor(rng() * 9)}.${Math.floor(rng() * 20)}.${Math.floor(rng() * 10)}`,
      helm: { releaseName: c.name, valueFiles: [`values-${env}.yaml`] },
    }
    const source =
      c.kind === "helm"
        ? helmSource
        : c.kind === "kustomize"
          ? { repoURL, path: `apps/${c.name}/overlays/${env}`, targetRevision: "main", kustomize: {} }
          : c.kind === "plugin"
            ? {
                repoURL,
                path: `apps/${c.name}`,
                targetRevision: "main",
                plugin: { name: "argocd-vault-plugin" },
              }
            : { repoURL, path: `apps/${c.name}`, targetRevision: "HEAD", directory: { recurse: true } }

    const spec: NonNullable<ApiApplication["spec"]> = {
      project: c.project,
      destination: { name: cluster, namespace: c.namespace },
      syncPolicy: {
        ...(automated ? { automated: { prune: rng() < 0.6, selfHeal: rng() < 0.5 } } : {}),
        syncOptions: ["CreateNamespace=true", ...(rng() < 0.3 ? ["ServerSideApply=true"] : [])],
      },
    }
    if (c.kind === "multi") {
      spec.sources = [helmSource, { repoURL, targetRevision: "main", ref: "values" }]
    } else {
      spec.source = source
    }

    const historyLen = 1 + Math.floor(rng() * 5)
    const history = Array.from({ length: historyLen }, (_, h) => {
      // Deterministic: no extra rng() draws, so the generated set stays stable.
      const deployedAt = lastSync - (historyLen - 1 - h) * 86_400_000
      return {
        id: h,
        revision: sha(rng),
        deployedAt: new Date(deployedAt).toISOString(),
        deployStartedAt: new Date(deployedAt - (25_000 + h * 7_000)).toISOString(),
        ...(c.kind === "multi" ? { sources: spec.sources } : { source: spec.source }),
      }
    })

    const conditions =
      health === "Degraded" && rng() < 0.5
        ? [
            {
              type: "SyncError",
              message: `Deployment/${c.name} failed to progress: ProgressDeadlineExceeded`,
              lastTransitionTime: new Date(lastSync).toISOString(),
            },
          ]
        : failed
          ? [
              {
                type: "ComparisonError",
                message: `rpc error: failed to render manifests for ${c.name}`,
                lastTransitionTime: new Date(lastSync).toISOString(),
              },
            ]
          : []

    // Matches the fixed Deployment/Service/Ingress/ConfigMap/Secret names
    // `generateResourceTree` produces for this app, so the two merge cleanly
    // in the Resources tab. Index-based (not `rng()`), so it never shifts
    // the rest of this deterministic sequence; `i === 0` guarantees at
    // least one OutOfSync and one pruning-required resource regardless of
    // `count`.
    const configMapOutOfSync = i === 0 || i % 3 === 0
    const configMapRequiresPruning = i === 0 || i % 4 === 0
    const resourceStatuses: ApiApplicationResourceStatus[] = [
      { group: "apps", version: "v1", kind: "Deployment", namespace: c.namespace, name, status: sync },
      { version: "v1", kind: "Service", namespace: c.namespace, name, status: "Synced" },
      {
        group: "networking.k8s.io",
        version: "v1",
        kind: "Ingress",
        namespace: c.namespace,
        name,
        status: outOfSync ? "OutOfSync" : "Synced",
      },
      {
        version: "v1",
        kind: "ConfigMap",
        namespace: c.namespace,
        name: `${name}-config`,
        status: configMapOutOfSync ? "OutOfSync" : "Synced",
        requiresPruning: configMapRequiresPruning,
      },
      { version: "v1", kind: "Secret", namespace: c.namespace, name: `${name}-secret`, status: "Synced" },
    ]

    apps.push({
      metadata: {
        name,
        namespace: "argocd",
        uid: `uid-${env}-${i}`,
        creationTimestamp: new Date(created).toISOString(),
        labels: {
          "app.kubernetes.io/part-of": c.project,
          team: c.project === "observability" ? "sre" : "platform",
        },
      },
      spec,
      status: {
        health: {
          status: health,
          ...(health === "Degraded" ? { message: "Deployment has minimum availability: false" } : {}),
        },
        sync: { status: sync, revision, ...(c.kind === "multi" ? { revisions: [revision, sha(rng)] } : {}) },
        operationState: {
          phase: failed ? "Failed" : running ? "Running" : "Succeeded",
          message: failed
            ? "one or more objects failed to apply, reason: admission webhook denied the request"
            : running
              ? `waiting for healthy state of apps/Deployment/${c.name}`
              : "successfully synced (all tasks run)",
          startedAt: new Date(lastSync - 30_000).toISOString(),
          ...(running ? {} : { finishedAt: new Date(lastSync).toISOString() }),
          operation: { initiatedBy: automated ? { automated: true } : { username: "admin" } },
          syncResult: { revision },
        },
        history,
        summary: {
          images: [`ghcr.io/example-org/${c.name}:v${1 + (i % 5)}.${i % 10}.0`],
          ...(c.project === "observability"
            ? { externalURLs: [`https://${c.name}.${env}.example.com`] }
            : {}),
        },
        conditions,
        resources: resourceStatuses,
        reconciledAt: new Date(now - Math.floor(rng() * 180_000)).toISOString(),
        sourceType:
          c.kind === "helm"
            ? "Helm"
            : c.kind === "kustomize"
              ? "Kustomize"
              : c.kind === "plugin"
                ? "Plugin"
                : "Directory",
        ...(c.kind === "multi" ? { sourceTypes: ["Helm", "Directory"] } : {}),
      },
    })
  }
  return apps
}

/**
 * Deterministic Deployment → ReplicaSet → Pod(s) tree for one app, plus a
 * Service, Ingress, ConfigMap, Secret and (sometimes) a PersistentVolumeClaim.
 * The last pod is always Degraded so every app has at least one unhealthy
 * resource to exercise the error path.
 */
export function generateResourceTree(
  appName: string,
  namespace: string,
  rng: () => number,
): ApiResourceNode[] {
  const createdAt = new Date().toISOString()
  const deployUid = `${appName}-deploy`
  const rsName = `${appName}-7d8f9c`
  const rsUid = `${appName}-rs`

  const nodes: ApiResourceNode[] = [
    {
      group: "apps",
      version: "v1",
      kind: "Deployment",
      name: appName,
      namespace,
      uid: deployUid,
      health: { status: "Healthy" },
      info: [{ name: "Replicas", value: "3/3" }],
      createdAt,
    },
    {
      group: "apps",
      version: "v1",
      kind: "ReplicaSet",
      name: rsName,
      namespace,
      uid: rsUid,
      parentRefs: [
        { group: "apps", version: "v1", kind: "Deployment", name: appName, namespace, uid: deployUid },
      ],
      health: { status: "Healthy" },
      createdAt,
    },
  ]

  const podCount = 2 + Math.floor(rng() * 2)
  for (let i = 0; i < podCount; i++) {
    const degraded = i === podCount - 1
    nodes.push({
      version: "v1",
      kind: "Pod",
      name: `${rsName}-${(1000 + i).toString(36)}`,
      namespace,
      uid: `${appName}-pod-${i}`,
      parentRefs: [{ group: "apps", version: "v1", kind: "ReplicaSet", name: rsName, namespace, uid: rsUid }],
      health: degraded
        ? { status: "Degraded", message: "back-off restarting failed container" }
        : { status: "Healthy" },
      images: [`ghcr.io/example-org/${appName}:latest`],
      createdAt,
    })
  }

  nodes.push(
    {
      version: "v1",
      kind: "Service",
      name: appName,
      namespace,
      uid: `${appName}-svc`,
      health: { status: "Healthy" },
      createdAt,
    },
    {
      group: "networking.k8s.io",
      version: "v1",
      kind: "Ingress",
      name: appName,
      namespace,
      uid: `${appName}-ing`,
      health: { status: "Healthy" },
      createdAt,
    },
    {
      version: "v1",
      kind: "ConfigMap",
      name: `${appName}-config`,
      namespace,
      uid: `${appName}-cm`,
      createdAt,
    },
    {
      version: "v1",
      kind: "Secret",
      name: `${appName}-secret`,
      namespace,
      uid: `${appName}-secret`,
      createdAt,
    },
  )
  if (rng() < 0.3) {
    nodes.push({
      version: "v1",
      kind: "PersistentVolumeClaim",
      name: `${appName}-data`,
      namespace,
      uid: `${appName}-pvc`,
      health: { status: "Missing" },
      createdAt,
    })
  }
  return nodes
}

/**
 * A Deployment with no diff, a Service and a ConfigMap with plausible YAML
 * diffs, and a Secret (for the UI to mask) — fixed content, no randomness.
 */
export function generateManagedResources(appName: string, namespace: string): ApiResourceDiff[] {
  const deployManifest = `apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: ${appName}\n  namespace: ${namespace}\nspec:\n  replicas: 3\n`
  return [
    {
      group: "apps",
      kind: "Deployment",
      namespace,
      name: appName,
      targetState: deployManifest,
      liveState: deployManifest,
      normalizedLiveState: deployManifest,
      predictedLiveState: deployManifest,
      diff: "",
      modified: false,
      hook: false,
    },
    {
      kind: "Service",
      namespace,
      name: appName,
      targetState: `apiVersion: v1\nkind: Service\nmetadata:\n  name: ${appName}\nspec:\n  ports:\n  - port: 80\n`,
      liveState: `apiVersion: v1\nkind: Service\nmetadata:\n  name: ${appName}\nspec:\n  ports:\n  - port: 8080\n`,
      normalizedLiveState: `apiVersion: v1\nkind: Service\nmetadata:\n  name: ${appName}\nspec:\n  ports:\n  - port: 8080\n`,
      predictedLiveState: `apiVersion: v1\nkind: Service\nmetadata:\n  name: ${appName}\nspec:\n  ports:\n  - port: 80\n`,
      diff: "--- target\n+++ live\n-  - port: 80\n+  - port: 8080\n",
      modified: true,
      hook: false,
    },
    {
      kind: "ConfigMap",
      namespace,
      name: `${appName}-config`,
      targetState: `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${appName}-config\ndata:\n  LOG_LEVEL: info\n`,
      liveState: `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${appName}-config\ndata:\n  LOG_LEVEL: debug\n`,
      normalizedLiveState: `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${appName}-config\ndata:\n  LOG_LEVEL: debug\n`,
      predictedLiveState: `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${appName}-config\ndata:\n  LOG_LEVEL: info\n`,
      diff: "--- target\n+++ live\n-  LOG_LEVEL: info\n+  LOG_LEVEL: debug\n",
      modified: true,
      hook: false,
    },
    {
      kind: "Secret",
      namespace,
      name: `${appName}-secret`,
      targetState: `apiVersion: v1\nkind: Secret\nmetadata:\n  name: ${appName}-secret\ndata:\n  password: ${btoa("s3cr3t-value")}\n`,
      liveState: `apiVersion: v1\nkind: Secret\nmetadata:\n  name: ${appName}-secret\ndata:\n  password: ${btoa("s3cr3t-value")}\n`,
      normalizedLiveState: `apiVersion: v1\nkind: Secret\nmetadata:\n  name: ${appName}-secret\ndata:\n  password: ${btoa("s3cr3t-value")}\n`,
      predictedLiveState: `apiVersion: v1\nkind: Secret\nmetadata:\n  name: ${appName}-secret\ndata:\n  password: ${btoa("s3cr3t-value")}\n`,
      diff: "",
      modified: false,
      hook: false,
    },
  ]
}

/** A few ordered Kubernetes-style events for the app's pods. */
export function generateEvents(appName: string, namespace: string, now: number): ApiEvent[] {
  return [
    {
      type: "Normal",
      reason: "Scheduled",
      message: `Successfully assigned ${namespace}/${appName}-pod-0 to node-1`,
      count: 1,
      firstTimestamp: new Date(now - 600_000).toISOString(),
      lastTimestamp: new Date(now - 600_000).toISOString(),
      involvedObject: { kind: "Pod", name: `${appName}-pod-0`, namespace },
    },
    {
      type: "Normal",
      reason: "Pulled",
      message: `Container image "ghcr.io/example-org/${appName}:latest" already present on machine`,
      count: 1,
      firstTimestamp: new Date(now - 580_000).toISOString(),
      lastTimestamp: new Date(now - 580_000).toISOString(),
      involvedObject: { kind: "Pod", name: `${appName}-pod-0`, namespace },
    },
    {
      type: "Warning",
      reason: "BackOff",
      message: "Back-off restarting failed container",
      count: 4,
      firstTimestamp: new Date(now - 300_000).toISOString(),
      lastTimestamp: new Date(now - 30_000).toISOString(),
      involvedObject: { kind: "Pod", name: `${appName}-pod-1`, namespace },
    },
  ]
}

/** Deterministic log lines for one pod, starting at `startSeq`. */
export function generateLogLines(podName: string, count: number, startSeq = 0): string[] {
  return Array.from({ length: count }, (_, i) => {
    const seq = startSeq + i
    return `${podName} ${seq.toString().padStart(4, "0")} level=info msg="heartbeat ${seq}"`
  })
}
