import { describe, expect, it } from 'vitest'
import {
  buildSystemAccountApplicationBulkReviewPlan,
  buildSystemAccountApplicationReviewPlan,
  buildSystemAccountInvitationPlan,
  buildSystemAccountPasswordResetPlan,
  buildSystemAccountRoleUpdatePlan,
  buildSystemAccountStatusUpdatePlan,
  buildSystemApprovalFlowInstanceReviewPlan,
  buildSystemApprovalFlowUpdatePlan,
  evaluateSystemAccountsLoad,
  evaluateSystemApprovalFlowSlaState,
  formatApprovalConsensusType,
  formatApprovalInstanceStatus,
  normalizeSystemAccountApplicationListPayload,
  normalizeSystemAccountPermissionExplanationPayload,
  normalizeSystemAccountListPayload,
  normalizeSystemApprovalFlowInstanceListPayload,
  normalizeSystemApprovalFlowListPayload
} from '@/modules/system/system-accounts-page-logic'

describe('system accounts page flow', () => {
  it('guards duplicate loads and normalizes account payloads', () => {
    expect(evaluateSystemAccountsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateSystemAccountsLoad({ loading: false })).toEqual({ status: 'ready' })

    expect(
      normalizeSystemAccountListPayload(
        {
          accounts: [
            {
              id: ' account-1 ',
              phone: ' 13900000000 ',
              nickname: ' 平台管理员 ',
              userType: ' pc_admin ',
              status: ' active ',
              roles: [{ id: 2, code: ' pc_admin ', name: ' PC管理员 ', type: ' admin ' }],
              sessionSummary: {
                activeSessionCount: 2,
                lastLoginAt: '2026-05-05T00:00:00.000Z'
              },
              createdAt: '2026-05-01T00:00:00.000Z',
              updatedAt: '2026-05-05T00:00:00.000Z'
            }
          ],
          pagination: { current: 2, pageSize: 10, total: 1, pages: 1 }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      accounts: [
        {
          id: 'account-1',
          phone: '13900000000',
          userType: 'pc_admin',
          status: 'active',
          roles: [{ code: 'pc_admin' }],
          sessionSummary: {
            activeSessionCount: 2
          }
        }
      ],
      pagination: { current: 2, pageSize: 10, total: 1, pages: 1 }
    })
  })

  it('normalizes account permission explanation with role sources and high-risk flags', () => {
    expect(
      normalizeSystemAccountPermissionExplanationPayload({
        account: {
          id: ' account-1 ',
          phone: ' 13900000000 ',
          nickname: ' 平台管理员 ',
          userType: ' pc_admin ',
          status: ' active ',
          roles: [{ id: 6, code: ' finance_admin ', name: ' 财务管理员 ', type: ' admin ' }],
          sessionSummary: {},
          createdAt: '2026-05-10T00:00:00.000Z'
        },
        roles: [{ id: 6, code: ' finance_admin ', name: ' 财务管理员 ', type: ' admin ' }],
        permissions: [
          {
            actionCode: ' finance.refunds.review ',
            moduleCode: ' finance ',
            label: ' 退款审核 ',
            dataScopeType: ' platform ',
            riskLevel: ' high ',
            requiresSecondConfirm: true,
            sourceRoles: [{ id: 6, code: ' finance_admin ', name: ' 财务管理员 ', type: ' admin ' }],
            sources: [
              {
                roleCode: ' finance_admin ',
                roleName: ' 财务管理员 ',
                roleType: ' admin ',
                source: ' stored_role_permission '
              }
            ]
          }
        ],
        permissionCatalog: [
          { actionCode: ' finance.refunds.review ', moduleCode: ' finance ', label: ' 退款审核 ', dataScopeType: ' platform ', riskLevel: ' high ', requiresSecondConfirm: true }
        ],
        menuVisibility: [
          { actionCode: ' finance.refunds.review ', moduleCode: ' finance ', label: ' 退款审核 ', dataScopeType: ' platform ', visible: true, sourceRoleCodes: [' finance_admin ', 'finance_admin'] }
        ],
        dataScope: { type: ' platform ', storeId: ' ', organizationId: null },
        highRiskMissingPermissions: [
          { actionCode: ' coupon.templates.manage ', moduleCode: ' coupon ', label: ' 作废券 ', dataScopeType: ' platform ', riskLevel: ' high ', requiresSecondConfirm: true }
        ]
      })
    ).toMatchObject({
      account: {
        id: 'account-1',
        phone: '13900000000'
      },
      roles: [{ code: 'finance_admin' }],
      permissions: [
        {
          actionCode: 'finance.refunds.review',
          riskLevel: 'high',
          requiresSecondConfirm: true,
          sources: [{ roleCode: 'finance_admin', source: 'stored_role_permission' }]
        }
      ],
      menuVisibility: [
        {
          actionCode: 'finance.refunds.review',
          visible: true,
          sourceRoleCodes: ['finance_admin']
        }
      ],
      dataScope: { type: 'platform', storeId: null },
      highRiskMissingPermissions: [
        {
          actionCode: 'coupon.templates.manage',
          riskLevel: 'high',
          requiresSecondConfirm: true
        }
      ]
    })
  })

  it('builds guarded account status and role update plans', () => {
    const account = normalizeSystemAccountListPayload(
      {
        accounts: [
          {
            id: 'account-1',
            phone: '13900000000',
            nickname: '平台管理员',
            userType: 'pc_admin',
            status: 'active',
            roles: [{ id: 2, code: 'pc_admin', name: 'PC管理员', type: 'admin' }],
            sessionSummary: {},
            createdAt: '',
            updatedAt: ''
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).accounts[0]

    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: 'account-1', account, status: 'frozen', reason: 'x' })).toEqual({
      status: 'busy'
    })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account, status: 'active', reason: 'x' })).toEqual({
      status: 'invalid',
      reason: 'same_status'
    })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account, status: 'frozen', reason: ' ' })).toEqual({
      status: 'invalid',
      reason: 'missing_reason'
    })
    expect(buildSystemAccountStatusUpdatePlan({ activeAccountId: '', account, status: 'frozen', reason: ' risk ' })).toEqual({
      status: 'ready',
      payload: {
        accountId: 'account-1',
        status: 'frozen',
        reason: 'risk'
      }
    })

    expect(
      buildSystemAccountRoleUpdatePlan({
        activeAccountId: '',
        account,
        roles: [
          { id: '5', code: ' store_operator ', name: ' 门店运营 ', type: ' admin ' },
          { id: 0, code: ' ', name: 'empty', type: 'admin' }
        ],
        reason: ' role sync '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'account-1',
        roles: [{ id: 5, code: 'store_operator', name: '门店运营', type: 'admin' }],
        reason: 'role sync'
      }
    })
  })

  it('normalizes account applications and guards review actions', () => {
    expect(
      normalizeSystemAccountApplicationListPayload(
        {
          applications: [
            {
              id: ' app-1 ',
              applicationNo: ' SAA20260507ABC123 ',
              accountId: ' account-1 ',
              targetUserType: ' mobile_admin ',
              roleCode: ' mobile_admin ',
              applicantName: ' Ops Applicant ',
              applicantPhone: ' 13855550101 ',
              storeId: ' store_hz_001 ',
              reason: ' field ops ',
              status: ' pending ',
              applicant: {
                id: ' account-1 ',
                phone: ' 13855550101 ',
                nickname: ' Applicant '
              },
              createdAt: '2026-05-07T00:00:00.000Z',
              updatedAt: '2026-05-07T00:00:00.000Z'
            },
            null
          ],
          pagination: { current: '2', pageSize: 10, total: 1, pages: 1 }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      applications: [
        {
          id: 'app-1',
          applicationNo: 'SAA20260507ABC123',
          targetUserType: 'mobile_admin',
          roleCode: 'mobile_admin',
          applicantPhone: '13855550101',
          status: 'pending',
          applicant: {
            phone: '13855550101'
          }
        }
      ],
      pagination: { current: 2, pageSize: 10, total: 1, pages: 1 }
    })

    expect(
      buildSystemAccountApplicationReviewPlan({
        activeApplicationId: 'app-1',
        application: { id: 'app-1', status: 'pending' },
        action: 'approve',
        remark: 'ok'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildSystemAccountApplicationReviewPlan({
        activeApplicationId: '',
        application: { id: '', status: 'pending' },
        action: 'approve',
        remark: 'ok'
      })
    ).toEqual({ status: 'invalid', reason: 'missing_application' })
    expect(
      buildSystemAccountApplicationReviewPlan({
        activeApplicationId: '',
        application: { id: 'app-1', status: 'approved' },
        action: 'approve',
        remark: 'ok'
      })
    ).toEqual({ status: 'invalid', reason: 'already_reviewed' })
    expect(
      buildSystemAccountApplicationReviewPlan({
        activeApplicationId: '',
        application: { id: 'app-1', status: 'pending' },
        action: 'approve',
        remark: ' '
      })
    ).toEqual({ status: 'invalid', reason: 'missing_remark' })
    expect(
      buildSystemAccountApplicationReviewPlan({
        activeApplicationId: '',
        application: { id: 'app-1', status: 'pending' },
        action: 'reject',
        remark: ' data missing '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        applicationId: 'app-1',
        action: 'reject',
        remark: 'data missing'
      }
    })
  })
  it('normalizes advanced approval flows and builds guarded operation plans', () => {
    expect(
      normalizeSystemApprovalFlowListPayload({
        flows: [
          {
            id: ' flow-1 ',
            roleCode: ' store_operator ',
            roleName: ' 门店运营 ',
            targetUserType: ' pc_admin ',
            enabled: true,
            version: '3',
            consensusType: ' quorum ',
            slaHours: '48',
            escalationRoleCode: ' pc_admin ',
            steps: [
              {
                stepCode: ' store_binding_review ',
                stepName: ' 门店绑定复核 ',
                approverRoleCode: ' pc_admin ',
                approverRoleCodes: [' pc_admin ', ' finance_admin ', 'pc_admin'],
                required: true,
                requiredApprovals: '2',
                consensusType: ' quorum ',
                slaHours: '12',
                sequence: '1'
              },
              { stepCode: '', stepName: '空步骤', approverRoleCode: 'pc_admin', required: true }
            ],
            updatedAt: '2026-05-09T00:00:00.000Z'
          },
          null
        ]
      })
    ).toEqual({
      flows: [
        {
          id: 'flow-1',
          roleCode: 'store_operator',
          roleName: '门店运营',
          targetUserType: 'pc_admin',
          enabled: true,
          version: 3,
          consensusType: 'quorum',
          slaHours: 48,
          escalationRoleCode: 'pc_admin',
          steps: [
            {
              stepCode: 'store_binding_review',
              stepName: '门店绑定复核',
              approverRoleCode: 'pc_admin',
              approverRoleCodes: ['pc_admin', 'finance_admin'],
              required: true,
              requiredApprovals: 2,
              consensusType: 'quorum',
              slaHours: 12,
              sequence: 1
            }
          ],
          updatedAt: '2026-05-09T00:00:00.000Z'
        }
      ]
    })

    expect(
      buildSystemApprovalFlowUpdatePlan({
        activeOperation: 'approval-flow',
        roleCode: 'store_operator',
        enabled: true,
        steps: [{ stepCode: 'store_binding_review', stepName: '门店绑定复核', approverRoleCode: 'pc_admin', required: true }],
        reason: 'ok'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildSystemApprovalFlowUpdatePlan({ activeOperation: '', roleCode: ' ', enabled: true, steps: [], reason: 'ok' })
    ).toEqual({ status: 'invalid', reason: 'missing_role' })
    expect(
      buildSystemApprovalFlowUpdatePlan({
        activeOperation: '',
        roleCode: 'store_operator',
        enabled: true,
        steps: [],
        reason: 'ok'
      })
    ).toEqual({ status: 'invalid', reason: 'missing_steps' })
    expect(
      buildSystemApprovalFlowUpdatePlan({
        activeOperation: '',
        roleCode: 'store_operator',
        enabled: true,
        consensusType: 'quorum',
        slaHours: 48,
        escalationRoleCode: 'pc_admin',
        steps: [
          {
            stepCode: 'store_binding_review',
            stepName: '门店绑定复核',
            approverRoleCodes: ['pc_admin'],
            requiredApprovals: 2,
            consensusType: 'quorum',
            required: true
          }
        ],
        reason: 'ok'
      })
    ).toEqual({ status: 'invalid', reason: 'invalid_quorum' })
    expect(
      buildSystemApprovalFlowUpdatePlan({
        activeOperation: '',
        roleCode: 'store_operator',
        enabled: true,
        consensusType: 'quorum',
        slaHours: '48',
        escalationRoleCode: ' pc_admin ',
        steps: [
          {
            stepCode: ' store_binding_review ',
            stepName: ' 门店绑定复核 ',
            approverRoleCodes: [' pc_admin ', ' finance_admin '],
            requiredApprovals: '2',
            consensusType: ' quorum ',
            slaHours: '12',
            required: true
          }
        ],
        reason: ' 双节点复核 '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        roleCode: 'store_operator',
        enabled: true,
        consensusType: 'quorum',
        slaHours: 48,
        escalationRoleCode: 'pc_admin',
        steps: [
          {
            stepCode: 'store_binding_review',
            stepName: '门店绑定复核',
            approverRoleCode: 'pc_admin',
            approverRoleCodes: ['pc_admin', 'finance_admin'],
            required: true,
            requiredApprovals: 2,
            consensusType: 'quorum',
            slaHours: 12,
            sequence: 1
          }
        ],
        reason: '双节点复核'
      }
    })

    expect(
      buildSystemAccountInvitationPlan({
        activeOperation: '',
        phone: ' 13855550103 ',
        nickname: ' 门店运营 ',
        targetUserType: ' pc_admin ',
        roleCode: ' store_operator ',
        storeId: ' store_hz_001 ',
        password: ' IssuePass9! ',
        reason: ' 邀请 '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        phone: '13855550103',
        nickname: '门店运营',
        targetUserType: 'pc_admin',
        roleCode: 'store_operator',
        storeId: 'store_hz_001',
        password: 'IssuePass9!',
        reason: '邀请'
      }
    })
    expect(
      buildSystemAccountPasswordResetPlan({ activeOperation: '', account: { id: ' account-1 ' }, password: ' ResetPass9! ', reason: ' 重置 ' })
    ).toEqual({
      status: 'ready',
      payload: {
        accountId: 'account-1',
        password: 'ResetPass9!',
        reason: '重置'
      }
    })
    expect(
      buildSystemAccountApplicationBulkReviewPlan({
        activeOperation: '',
        applications: [
          { id: ' app-1 ', status: 'pending' },
          { id: ' app-2 ', status: 'approved' },
          { id: 'app-1', status: 'pending' }
        ],
        action: ' approve ',
        remark: ' 批量通过 '
      })
    ).toEqual({
      status: 'ready',
      payload: {
        applicationIds: ['app-1'],
        action: 'approve',
        remark: '批量通过'
      }
    })
  })

  it('normalizes approval flow instances and renders Chinese SLA states', () => {
    expect(formatApprovalConsensusType('all')).toBe('全部会签')
    expect(formatApprovalConsensusType('any')).toBe('任一通过')
    expect(formatApprovalConsensusType('quorum')).toBe('指定人数通过')
    expect(formatApprovalInstanceStatus('pending')).toBe('审批中')
    expect(formatApprovalInstanceStatus('unknown')).toBe('未知状态')

    expect(
      normalizeSystemApprovalFlowInstanceListPayload(
        {
          instances: [
            {
              id: ' instance-1 ',
              roleCode: ' store_operator ',
              roleName: ' 门店运营 ',
              targetUserType: ' pc_admin ',
              flowVersion: '2',
              businessType: ' staff_account ',
              businessId: ' app-1 ',
              status: ' pending ',
              slaDueAt: '2026-05-10T12:00:00.000Z',
              createdAt: '2026-05-10T00:00:00.000Z',
              updatedAt: '2026-05-10T00:00:00.000Z',
              nodes: [
                {
                  id: ' node-1 ',
                  stepCode: ' permission_review ',
                  stepName: ' 权限模板复核 ',
                  sequence: '2',
                  approverRoleCodes: [' pc_admin ', ' finance_admin ', 'pc_admin'],
                  requiredApprovals: '2',
                  consensusType: ' quorum ',
                  slaHours: '4',
                  status: ' pending ',
                  approvalCount: '1',
                  rejectedCount: '0',
                  dueAt: '2026-05-10T04:00:00.000Z',
                  approvals: [{ id: ' approval-1 ', action: ' approve ', actorName: ' 平台管理员 ' }]
                }
              ]
            },
            null
          ],
          pagination: { current: '1', pageSize: '10', total: '1', pages: '1' }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      instances: [
        {
          id: 'instance-1',
          roleCode: 'store_operator',
          status: 'pending',
          flowVersion: 2,
          nodes: [
            {
              id: 'node-1',
              approverRoleCodes: ['pc_admin', 'finance_admin'],
              requiredApprovals: 2,
              consensusType: 'quorum',
              approvalCount: 1,
              approvals: [{ id: 'approval-1', action: 'approve', actorName: '平台管理员' }]
            }
          ]
        }
      ],
      pagination: { current: 1, pageSize: 10, total: 1, pages: 1 }
    })

    expect(
      evaluateSystemApprovalFlowSlaState({
        status: 'pending',
        dueAt: '2026-05-10T04:00:00.000Z',
        now: new Date('2026-05-10T01:00:00.000Z')
      })
    ).toEqual({ status: 'warning', text: '即将超时：剩余 3 小时' })
    expect(
      evaluateSystemApprovalFlowSlaState({
        status: 'pending',
        dueAt: '2026-05-10T00:00:00.000Z',
        now: new Date('2026-05-10T01:00:00.000Z')
      })
    ).toEqual({ status: 'overdue', text: '已超时 1 小时' })
    expect(
      buildSystemApprovalFlowInstanceReviewPlan({
        activeOperation: '',
        instanceId: ' instance-1 ',
        nodeId: ' node-1 ',
        action: ' approve ',
        remark: ' 同意 '
      })
    ).toEqual({
      status: 'ready',
      payload: { instanceId: 'instance-1', nodeId: 'node-1', action: 'approve', remark: '同意' }
    })
  })
})
