import { request } from './http'
import {
  appendOptionalPositiveIntegerParam,
  appendOptionalStringParam,
  buildQueryString,
  encodeRequiredPathParam,
  normalizeOptionalStringParam,
  normalizeRequiredStringParam
} from './params'
import type { AdminWorkbenchPayload } from './types/dashboard'
import type { AdminUploadAssetPayload } from './types/shared'
import type { AssignFulfillmentTaskParams, CreateFulfillmentTaskParams, FulfillmentAssignee, FulfillmentTaskListPayload, FulfillmentTaskQuery, FulfillmentTaskRecord, UpdateFulfillmentTaskStatusParams } from './types/fulfillment'

function buildTaskQuery(params?: FulfillmentTaskQuery) {
  const query = new URLSearchParams()
  const input = params && typeof params === 'object' ? params as Record<string, unknown> : null

  if (input) {
    appendOptionalStringParam(query, 'status', input.status, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'taskType', input.taskType, { omitValues: ['all'] })
    appendOptionalStringParam(query, 'orderNo', input.orderNo)
    appendOptionalStringParam(query, 'domain', input.domain, { omitValues: ['all'] })
    appendOptionalPositiveIntegerParam(query, 'page', input.page)
    appendOptionalPositiveIntegerParam(query, 'pageSize', input.pageSize)
  }

  return buildQueryString(query)
}

export function fetchAdminWorkbench() {
  return request<AdminWorkbenchPayload>('/admin/v1/workbench')
}

export function fetchFulfillmentAssignees() {
  return request<FulfillmentAssignee[]>('/admin/v1/fulfillment/assignees')
}

export function fetchFulfillmentTasks(params?: FulfillmentTaskQuery) {
  return request<FulfillmentTaskListPayload>(`/admin/v1/fulfillment/tasks${buildTaskQuery(params)}`)
}

export function createFulfillmentTask(payload: CreateFulfillmentTaskParams) {
  const input = payload as Partial<CreateFulfillmentTaskParams> | null | undefined
  const assigneeId = normalizeOptionalStringParam(input?.assigneeId)
  const dueAt = normalizeOptionalStringParam(input?.dueAt)
  const body: Partial<CreateFulfillmentTaskParams> & Pick<CreateFulfillmentTaskParams, 'orderNo' | 'taskType'> = {
    orderNo: normalizeRequiredStringParam(input?.orderNo, 'orderNo'),
    taskType: normalizeRequiredStringParam(input?.taskType, 'taskType') as CreateFulfillmentTaskParams['taskType']
  }

  if (assigneeId) {
    body.assigneeId = assigneeId
  }

  if (dueAt) {
    body.dueAt = dueAt
  }

  return request<FulfillmentTaskRecord>('/admin/v1/fulfillment/tasks', {
    method: 'POST',
    body: JSON.stringify(body)
  })
}

export function assignFulfillmentTask(taskId: string, payload: AssignFulfillmentTaskParams) {
  const input = payload as Partial<AssignFulfillmentTaskParams> | null | undefined
  const dueAt = normalizeOptionalStringParam(input?.dueAt)
  const body: AssignFulfillmentTaskParams = {
    assigneeId: normalizeRequiredStringParam(input?.assigneeId, 'assigneeId')
  }

  if (dueAt) {
    body.dueAt = dueAt
  }

  return request<FulfillmentTaskRecord>(
    `/admin/v1/fulfillment/tasks/${encodeRequiredPathParam(taskId, 'taskId')}/assign`,
    {
      method: 'PUT',
      body: JSON.stringify(body)
    }
  )
}

export function updateFulfillmentTaskStatus(taskId: string, payload: UpdateFulfillmentTaskStatusParams) {
  const input = payload as Partial<UpdateFulfillmentTaskStatusParams> | null | undefined
  const status = normalizeRequiredStringParam(input?.status, 'status')
  const note = normalizeOptionalStringParam(input?.note)
  const body: Record<string, unknown> = {
    status
  }

  if (note) {
    body.note = note
  }

  if (input?.completionResult && typeof input.completionResult === 'object') {
    body.completionResult = input.completionResult
  }

  if (input?.assetIntake && typeof input.assetIntake === 'object') {
    body.assetIntake = input.assetIntake
  }

  return request<FulfillmentTaskRecord>(
    `/admin/v1/fulfillment/tasks/${encodeRequiredPathParam(taskId, 'taskId')}/status`,
    {
      method: 'PUT',
      body: JSON.stringify(body)
    }
  )
}

export function uploadFulfillmentTaskEvidence(taskId: string, file: File) {
  const formData = new FormData()
  formData.append('file', file)

  return request<AdminUploadAssetPayload>(
    `/admin/v1/fulfillment/tasks/${encodeRequiredPathParam(taskId, 'taskId')}/evidence/upload`,
    {
      method: 'POST',
      body: formData
    }
  )
}
