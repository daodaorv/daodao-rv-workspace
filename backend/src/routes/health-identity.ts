export interface HealthIdentityConfig {
  nodeEnv: string
  isolatedTestToken: string
}

export function canExposeIsolatedDatabaseIdentity(config: HealthIdentityConfig, token: string | undefined) {
  return config.nodeEnv === 'test' && Boolean(config.isolatedTestToken) && token === config.isolatedTestToken
}
