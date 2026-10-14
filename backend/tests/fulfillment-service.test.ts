import { describe, expect, it } from 'vitest'

describe('fulfillment service helpers', () => {
  it('rejects a VIN scan source with surrounding whitespace', async () => {
    const { buildFulfillmentTaskCompletionResultWriteInput } = await import('../src/services/fulfillment-service.js')
    expect(() => buildFulfillmentTaskCompletionResultWriteInput({
      taskId: 'task-1', taskType: 'pickup', taskStatus: 'completed', operatorId: 'operator-1',
      completionResult: { metrics: { scan: { source: ' Vehicle_Vin ', code: 'LFV3A24G9P3000001' } } }
    })).toThrow()
  })

  it.each([
    { metrics: { vin: 'LFV3A24G9P3000001' } },
    { metrics: { scan: { vehicleVin: 'LFV3A24G9P3000001' } } },
    { metrics: { scans: [{ vehicle_vin: 'LFV3A24G9P3000001' }] } },
    { metrics: { scan: { source: 'vehicle_vin', code: 'LFV3A24G9P3000001' } } },
    { assetIntake: { nested: { vin: 'LFV3A24G9P3000001' } } }
  ])('rejects VIN in completion JSON before building a database write: %j', async ({ metrics, assetIntake }) => {
    const { buildFulfillmentTaskCompletionResultWriteInput } = await import('../src/services/fulfillment-service.js')
    expect(() => buildFulfillmentTaskCompletionResultWriteInput({
      taskId: 'task-1', taskType: 'pickup', taskStatus: 'completed', operatorId: 'operator-1',
      completionResult: { metrics }, assetIntake
    })).toThrow()
  })

  it('retains ordinary scan metadata and source values in completion JSON', async () => {
    const { buildFulfillmentTaskCompletionResultWriteInput } = await import('../src/services/fulfillment-service.js')
    const write = buildFulfillmentTaskCompletionResultWriteInput({
      taskId: 'task-1', taskType: 'pickup', taskStatus: 'completed', operatorId: 'operator-1',
      completionResult: { metrics: { scan: { source: 'license_plate', code: '浙A12345' } } }
    })
    expect(write.create.metrics).toEqual({ scan: { source: 'license_plate', code: '浙A12345' } })
  })
  it('builds completion result write data with metrics, asset intake snapshot, and operator traceability', async () => {
    const service = await import('../src/services/fulfillment-service.js') as Record<string, unknown>
    const build = service.buildFulfillmentTaskCompletionResultWriteInput as
      | ((input: {
        taskId: string
        taskType: string
        taskStatus: string
        operatorId: string
        completionResult?: {
          resultType?: string
          summary?: string
          mileage?: number
          costCents?: number
          checklist?: unknown[]
          metrics?: Record<string, unknown>
          assetIds?: string[]
          issueReports?: unknown[]
        }
        assetIntake?: Record<string, unknown>
      }) => {
        create: Record<string, unknown>
        update: Record<string, unknown>
      })
      | undefined

    expect(typeof build).toBe('function')
    if (!build) {
      return
    }

    const writeInput = build({
      taskId: 'task-1',
      taskType: 'pickup',
      taskStatus: 'completed',
      operatorId: 'operator-1',
      completionResult: {
        resultType: 'pc_admin_pickup_completion',
        summary: 'pickup completed',
        mileage: 12345,
        costCents: 3500,
        checklist: [{ code: 'pickup_signature', passed: true }],
        metrics: {
          fuelLevel: '80%'
        },
        assetIds: ['asset-pickup-1'],
        issueReports: [{ code: 'pickup_exception', resolved: false }]
      },
      assetIntake: {
        assetStatus: 'onboarded',
        vehicleId: 'vehicle-1'
      }
    })

    expect(writeInput.create).toMatchObject({
      taskId: 'task-1',
      taskType: 'pickup',
      resultType: 'pc_admin_pickup_completion',
      status: 'completed',
      summary: 'pickup completed',
      costCents: 3500,
      metrics: {
        fuelLevel: '80%',
        mileage: 12345
      },
      attachments: ['asset-pickup-1'],
      issueReports: [{ code: 'pickup_exception', resolved: false }],
      createdById: 'operator-1',
      assetIntake: {
        assetStatus: 'onboarded',
        vehicleId: 'vehicle-1'
      }
    })
    expect(writeInput.update).toMatchObject({
      taskType: 'pickup',
      resultType: 'pc_admin_pickup_completion',
      status: 'completed',
      createdById: 'operator-1'
    })
    expect(writeInput.update).not.toHaveProperty('taskId')
  })

  it('exposes hosting asset intake and order sync orchestration from the service layer', async () => {
    const service = await import('../src/services/fulfillment-service.js') as Record<string, unknown>

    expect(typeof service.syncHostingAssetIntake).toBe('function')
    expect(typeof service.writeFulfillmentTaskCompletionResult).toBe('function')
    expect(typeof service.syncFulfillmentOrderAfterTaskCompletion).toBe('function')
    expect(typeof service.syncFulfillmentOrderAfterTaskProgress).toBe('function')
  })

  it('binds only the exact task media key and honors the configured OSS prefix', async () => {
    const service = await import('../src/services/fulfillment-service.js') as Record<string, unknown>
    const bind = service.bindFulfillmentPrivateAssets as (tx: any, taskId: string, operatorId: string, assetIds: string[], field?: string, purpose?: string) => Promise<string[]>
    const asset = { id: 'asset-evidence', objectKey: 'tenant-a/private/fulfillment/task-1/evidence/photo.jpg' }
    const tx = {
      systemConfig: { findUnique: async () => ({ value: { pathPrefix: 'tenant-a' } }) },
      fileAsset: {
        findMany: async ({ where }: any) => where.objectKey.startsWith.startsWith('tenant-a/private/fulfillment/task-1/') ? [asset] : []
      },
      fileAssetReference: { createMany: async () => ({ count: 1 }) }
    }
    await expect(bind(tx, 'task-1', 'operator-1', ['asset-evidence'], 'completionResult', 'evidence')).resolves.toEqual(['asset-evidence'])

    const wrongPurpose = { ...asset, id: 'asset-attachment', objectKey: 'tenant-a/private/fulfillment/task-1/attachment/photo.jpg' }
    const wrongPurposeTx = {
      ...tx,
      fileAsset: { findMany: async () => [wrongPurpose] }
    }
    await expect(bind(wrongPurposeTx, 'task-1', 'operator-1', ['asset-attachment'], 'completionResult', 'evidence')).rejects.toMatchObject({ statusCode: 400 })
  })
})
