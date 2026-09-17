export interface TestDataMutationEnvironment {
  NODE_ENV?: string
  DATABASE_URL?: string
  ALLOW_TEST_DATA_MUTATION?: string
  [key: string]: string | undefined
}

export interface TestDataMutationContext {
  nodeEnv: string
  databaseName: string
}

export function assertTestDataMutationAllowed(
  env?: TestDataMutationEnvironment
): TestDataMutationContext
