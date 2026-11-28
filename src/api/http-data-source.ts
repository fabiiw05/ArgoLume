import type { Application, ArgoVersion } from "../domain/application.ts"
import { getApplication, listApplications } from "./applications.ts"
import type { ArgoHttpClient } from "./client.ts"
import type { ApplicationRef, ArgoDataSource, ListApplicationsOptions } from "./data-source.ts"
import { getVersion } from "./version.ts"

export class HttpArgoDataSource implements ArgoDataSource {
  readonly kind = "http" as const

  constructor(private readonly client: ArgoHttpClient) {}

  get contextName(): string {
    return this.client.contextName
  }

  get readOnly(): boolean {
    return this.client.readOnly
  }

  get webUrl(): string {
    return this.client.baseUrl
  }

  getVersion(signal?: AbortSignal): Promise<ArgoVersion> {
    return getVersion(this.client, signal)
  }

  listApplications(options?: ListApplicationsOptions, signal?: AbortSignal): Promise<Application[]> {
    return listApplications(this.client, options, signal)
  }

  getApplication(ref: ApplicationRef, signal?: AbortSignal): Promise<Application> {
    return getApplication(this.client, ref, signal)
  }
}
