declare module '../../../scripts/hosting-owner-car-test-cleanup.mjs' {
  export function cleanupOwnerCarTestArtifacts(options?: {
    customerPhone?: string
  }): Promise<{
    applications: number
    bindings: number
    vehicles: number
  }>
}
