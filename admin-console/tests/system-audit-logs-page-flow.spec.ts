import { describe, expect, it } from 'vitest'
import {
  SYSTEM_AUDIT_MODULE_OPTIONS,
  buildSystemAuditLogExportPlan,
  evaluateSystemAuditLogLoad,
  normalizeSystemAuditLogListPayload
} from '@/modules/system/system-audit-logs-page-logic'

describe('system audit logs page flow', () => {
  it('exposes non-system audit module filters for cross-domain traces', () => {
    expect(SYSTEM_AUDIT_MODULE_OPTIONS).toContainEqual({ label: '全部模块', value: 'all' })
    expect(SYSTEM_AUDIT_MODULE_OPTIONS).toContainEqual({ label: '履约协同', value: 'fulfillment' })
  })

  it('guards duplicate loads and normalizes audit logs', () => {
    expect(evaluateSystemAuditLogLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateSystemAuditLogLoad({ loading: false })).toEqual({ status: 'ready' })

    expect(
      normalizeSystemAuditLogListPayload(
        {
          logs: [
            {
              id: ' log-1 ',
              module: ' system ',
              action: ' system.account.status.update ',
              actorId: ' actor-1 ',
              actorPhone: ' 13900000000 ',
              targetType: ' account ',
              targetId: ' account-1 ',
              reason: ' risk ',
              before: { status: 'active' },
              after: { status: 'disabled' },
              metadata: { ip: '127.0.0.1' },
              createdAt: '2026-05-05T00:00:00.000Z'
            }
          ],
          pagination: { current: 3, pageSize: 5, total: 1, pages: 1 }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      logs: [
        {
          id: 'log-1',
          module: 'system',
          action: 'system.account.status.update',
          actorPhone: '13900000000',
          targetType: 'account',
          targetId: 'account-1',
          reason: 'risk',
          before: { status: 'active' },
          after: { status: 'disabled' },
          metadata: { ip: '127.0.0.1' }
        }
      ],
      pagination: { current: 3, pageSize: 5, total: 1, pages: 1 }
    })
  })

  it('builds sanitized audit log export plans', () => {
    expect(buildSystemAuditLogExportPlan({ exporting: true, filters: {} })).toEqual({ status: 'busy' })
    expect(
      buildSystemAuditLogExportPlan({
        exporting: false,
        filters: {
          module: ' system ',
          action: ' system.account.status.update ',
          actorId: ' actor/1 ',
          targetType: ' all ',
          targetId: ' account/1 ',
          from: ' 2026-05-01 ',
          to: ' 2026-05-06 ',
          page: 3,
          pageSize: 100
        }
      })
    ).toEqual({
      status: 'ready',
      query: {
        module: 'system',
        action: 'system.account.status.update',
        actorId: 'actor/1',
        targetId: 'account/1',
        from: '2026-05-01',
        to: '2026-05-06',
        page: 3,
        pageSize: 100
      }
    })

    expect(
      buildSystemAuditLogExportPlan({
        exporting: false,
        filters: {
          module: ' fulfillment ',
          action: ' fulfillment.task.status.update ',
          targetType: ' fulfillment_task ',
          targetId: ' task/1 '
        }
      })
    ).toEqual({
      status: 'ready',
      query: {
        module: 'fulfillment',
        action: 'fulfillment.task.status.update',
        targetType: 'fulfillment_task',
        targetId: 'task/1'
      }
    })
  })

  it('redacts sensitive audit payload fields before writing page state', () => {
    const normalized = normalizeSystemAuditLogListPayload(
      {
        logs: [
          {
            id: 'log-sensitive',
            module: 'system',
            action: 'system.audit.redaction.fixture',
            targetType: 'account',
            targetId: 'account-1',
            before: {
              profile: {
                realName: '张三',
                idCard: '330102199001011234',
                driverLicenseNo: 'DL-SECRET-001',
                nested: {
                  bankAccountNo: '6222020202020202020'
                }
              }
            },
            after: {
              paymentProofAttachments: ['https://example.com/proof-secret.jpg'],
              accessToken: 'secret-token-value',
              unchangedStatus: 'approved'
            },
            metadata: {
              taxValidationAttachments: ['https://example.com/tax-secret.pdf'],
              operatorNote: 'safe note'
            },
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ],
        pagination: { current: 1, pageSize: 20, total: 1, pages: 1 }
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(normalized.logs[0]).toMatchObject({
      before: {
        profile: {
          realName: '张三',
          idCard: '[REDACTED]',
          driverLicenseNo: '[REDACTED]',
          nested: {
            bankAccountNo: '[REDACTED]'
          }
        }
      },
      after: {
        paymentProofAttachments: '[REDACTED]',
        accessToken: '[REDACTED]',
        unchangedStatus: 'approved'
      },
      metadata: {
        taxValidationAttachments: '[REDACTED]',
        operatorNote: 'safe note'
      }
    })
    expect(JSON.stringify(normalized)).not.toContain('330102199001011234')
    expect(JSON.stringify(normalized)).not.toContain('DL-SECRET-001')
    expect(JSON.stringify(normalized)).not.toContain('6222020202020202020')
    expect(JSON.stringify(normalized)).not.toContain('secret-token-value')
    expect(JSON.stringify(normalized)).not.toContain('proof-secret.jpg')
    expect(JSON.stringify(normalized)).not.toContain('tax-secret.pdf')
  })
})
