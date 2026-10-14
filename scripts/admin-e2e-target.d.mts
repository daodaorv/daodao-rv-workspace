export function resolveAdminE2ETarget(sourceEnv?: NodeJS.ProcessEnv): {
  apiBaseUrl: string
  backendPort: number
  databaseName: string
}
