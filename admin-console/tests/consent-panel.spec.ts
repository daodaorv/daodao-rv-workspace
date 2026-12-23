import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { consentPanelState, createConsentPanel, type ConsentApi } from '../../shared/ui/consent-panel'

const published = {
  consentRecordingEnabled: true,
  documents: [
    { businessType: 'user_agreement', title: '服务协议', version: 2, pdfPath: '/v1/agreements/user_agreement/pdf' },
    { businessType: 'privacy_policy', title: '隐私政策', version: 1, pdfPath: '/v1/agreements/privacy_policy/pdf' },
  ],
} satisfies Awaited<ReturnType<ConsentApi['getPublishedAgreements']>>

it('两端发布页保持重大更新默认关闭、按阅读协议传参，已发布项锁定', () => {
  const pc = readFileSync(resolve('src/modules/system/pages/ContractTemplateManagerPage.vue'), 'utf8')
  const mobile = readFileSync(resolve('../mobile-admin/pages/system/contracts.vue'), 'utf8')
  for (const source of [pc, mobile]) {
    expect(source).toContain('const requiresReconfirmation = ref(false)')
    expect(source).toContain('requiresReconfirmation.value = false')
    expect(source).toMatch(/reading\(row(?:\.businessType)?\) \? \{ requiresReconfirmation: requiresReconfirmation\.value \} : \{\}/)
  }
  expect(pc).toContain("if (row.status === 'published' || saving.value) return")
  expect(mobile).toContain("publishing === item && item.status !== 'published'")
})

function fixture() {
  const state = consentPanelState()
  const initial = {
    documents: [
      { businessType: 'user_agreement', version: 2, status: 'reconfirm' },
      { businessType: 'privacy_policy', version: 1, status: 'required' },
    ],
    records: [],
  } satisfies Awaited<ReturnType<ConsentApi['getMyConsents']>>
  const api = {
    getPublishedAgreements: vi.fn<ConsentApi['getPublishedAgreements']>().mockResolvedValue(published),
    getMyConsents: vi.fn<ConsentApi['getMyConsents']>().mockResolvedValue(initial),
    confirmMyConsent: vi.fn<ConsentApi['confirmMyConsent']>(),
  }
  let account = ''
  const panel = createConsentPanel(state, async () => api, () => account)
  return { state, panel, api, initial, signIn: (id = 'staff-a') => { account = id } }
}

describe('本人同意界面模拟', () => {
  it('明确关闭时保留匿名阅读与独立勾选，登录和本人记录均不读写本人接口', async () => {
    const { state, panel, api, signIn } = fixture()
    api.getPublishedAgreements.mockResolvedValue({ ...published, consentRecordingEnabled: false })
    await panel.refresh(false)
    expect(state.checked).toEqual({})
    expect(state.published).toEqual(published.documents)
    for (const row of state.published) expect(panel.selectable(row, false)).toBe(true)
    signIn()
    await expect(panel.submit({ privacy_policy: 1 }, 'staff-a')).resolves.toBe('')
    await panel.refresh(true)
    expect(state.error).toBe('')
    expect(state.loaded).toBe(false)
    expect(state.documents).toEqual([])
    expect(state.records).toEqual([])
    expect(api.getMyConsents).not.toHaveBeenCalled()
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
  })

  it('目录异常、缺字段或非布尔时保持可重试，取得明确开启状态后才读写本人记录', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    signIn()
    const unavailable = [
      () => api.getPublishedAgreements.mockRejectedValue(new Error('目录不可用')),
      () => api.getPublishedAgreements.mockResolvedValue({ documents: published.documents }),
      () => api.getPublishedAgreements.mockResolvedValue({ ...published, consentRecordingEnabled: 'true' as unknown as boolean }),
    ]
    for (const simulate of unavailable) {
      simulate()
      await panel.refresh(true)
      await expect(panel.submit({ privacy_policy: 1 }, 'staff-a')).resolves.toBe('')
      expect(state.error).toContain('重试')
      expect(state.records).toEqual([])
      expect(state.loaded).toBe(false)
    }
    expect(api.getMyConsents).not.toHaveBeenCalled()
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
    api.getPublishedAgreements.mockResolvedValue(published)
    api.confirmMyConsent.mockResolvedValue(initial)
    await panel.refresh(true)
    expect(state.error).toBe('')
    state.checked.privacy_policy = 1
    await panel.submit()
    expect(api.confirmMyConsent).toHaveBeenCalledExactlyOnceWith({ businessType: 'privacy_policy', version: 1, confirmed: true })
  })

  it('登录前目录曾开启，登录后目录关闭时也不访问本人接口', async () => {
    const { state, panel, api, signIn } = fixture()
    await panel.refresh(false)
    state.checked.privacy_policy = 1
    api.getPublishedAgreements.mockResolvedValue({ ...published, consentRecordingEnabled: false })
    signIn()
    await expect(panel.submit({ ...state.checked }, 'staff-a')).resolves.toBe('')
    expect(state.recordingEnabled).toBe(false)
    expect(state.checked).toEqual({})
    expect(api.getMyConsents).not.toHaveBeenCalled()
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
  })
  it('允许匿名查看，勾选默认关闭，登录后逐文只提交本人勾选的实际版本', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    await panel.refresh(false)
    expect(state.published).toEqual(published.documents)
    expect(state.checked).toEqual({})
    expect(api.getMyConsents).not.toHaveBeenCalled()
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
    signIn()
    api.confirmMyConsent.mockResolvedValue(initial)
    await panel.submit({ privacy_policy: 1 }, 'staff-a')
    expect(api.confirmMyConsent.mock.calls).toEqual([[{ businessType: 'privacy_policy', version: 1, confirmed: true }]])
  })

  it('保留部分成功，异常后重查，版本冲突必须重新勾选', async () => {
    const { state, panel, api, signIn } = fixture()
    signIn()
    const successful = {
      documents: [
        { businessType: 'user_agreement', version: 2, status: 'confirmed' as const },
        { businessType: 'privacy_policy', version: 1, status: 'required' as const },
      ],
      records: [{ businessType: 'user_agreement' as const, version: 2, action: 'confirm', confirmedAt: '2026-12-22T08:00:00Z', source: 'admin' }],
    } satisfies Awaited<ReturnType<ConsentApi['getMyConsents']>>
    api.confirmMyConsent.mockResolvedValueOnce(successful).mockRejectedValueOnce(new Error('发布冲突'))
    api.getMyConsents.mockResolvedValueOnce({ documents: [
      { businessType: 'user_agreement', version: 2, status: 'required' },
      { businessType: 'privacy_policy', version: 1, status: 'required' },
    ], records: [] }).mockResolvedValueOnce({ ...successful, documents: [successful.documents[0], { businessType: 'privacy_policy', version: 3, status: 'reconfirm' }] })
    await expect(panel.submit({ user_agreement: 2, privacy_policy: 1 }, 'staff-a')).resolves.toContain('重新阅读')
    expect(state.records).toEqual(successful.records)
    expect(state.checked).toEqual({})
    expect(api.confirmMyConsent).toHaveBeenCalledTimes(2)
    expect(api.getMyConsents).toHaveBeenCalledTimes(2)
  })

  it('目录明确开启但本人接口返回 503 时不写入或显示成功，并允许刷新重试', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    signIn()
    api.getMyConsents.mockRejectedValue(new Error('503 服务不可用'))
    await expect(panel.submit({ user_agreement: 2 }, 'staff-a')).resolves.toContain('请刷新')
    expect(api.getMyConsents).toHaveBeenCalledTimes(2)
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
    expect(state.records).toEqual([])
    expect(state.checked).toEqual({})
    expect(state.loaded).toBe(false)
    api.getMyConsents.mockResolvedValue(initial)
    await panel.refresh(true)
    expect(state.error).toBe('')
    expect(state.documents).toEqual(initial.documents)
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
  })

  it('已确认的同版和普通更新只显示结果，不重复提交', async () => {
    const { state, panel, api, signIn } = fixture()
    signIn()
    api.getMyConsents.mockResolvedValue({ documents: [
      { businessType: 'user_agreement', version: 2, status: 'confirmed' },
      { businessType: 'privacy_policy', version: 1, status: 'updated' },
    ], records: [] })
    await expect(panel.submit({ user_agreement: 2, privacy_policy: 1 }, 'staff-a')).resolves.toBe('')
    expect(state.documents[1].status).toBe('updated')
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
  })

  it('切号刷新时丢弃上一账号晚到响应，以服务端状态区分普通更新和待重确认', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    signIn()
    let resolveOld!: (value: typeof initial) => void
    api.getMyConsents.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
      .mockResolvedValueOnce({ documents: [{ businessType: 'user_agreement', version: 2, status: 'updated' }, initial.documents[1]], records: [] })
    const old = panel.refresh(true)
    await vi.waitFor(() => expect(api.getMyConsents).toHaveBeenCalledTimes(1))
    state.checked.user_agreement = 2
    signIn('staff-b')
    await panel.refresh(true)
    resolveOld(initial)
    await old
    expect(state.checked).toEqual({})
    expect(state.documents[0].status).toBe('updated')
    expect(panel.selectable(published.documents[0], true)).toBe(false)
    expect(panel.selectable(published.documents[1], true)).toBe(true)
  })

  it('切号期间放弃旧提交的后续文种和晚到确认，并拒绝旧登录勾选', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    signIn()
    await panel.refresh(true)
    state.checked.user_agreement = 2
    state.checked.privacy_policy = 1
    state.error = '旧账号错误'
    let resolveConfirm!: (value: Awaited<ReturnType<ConsentApi['confirmMyConsent']>>) => void
    api.confirmMyConsent.mockReturnValueOnce(new Promise(resolve => { resolveConfirm = resolve }))
    const pending = panel.submit()
    await vi.waitFor(() => expect(api.confirmMyConsent).toHaveBeenCalledTimes(1))
    signIn('staff-b')
    // Deliberately submit before the view received its next account-change refresh.
    await panel.submit()
    await panel.submit({ privacy_policy: 1 }, 'staff-a')
    resolveConfirm({ ...initial, records: [{ businessType: 'user_agreement', version: 2, action: 'confirm', confirmedAt: '2026-12-22T08:00:00Z', source: 'admin' }] })
    await expect(pending).resolves.toBe('')
    expect(api.confirmMyConsent.mock.calls).toEqual([[{ businessType: 'user_agreement', version: 2, confirmed: true }]])
    expect(state.records).toEqual([])
    expect(state.checked).toEqual({})
    expect(state.error).toBe('')
  })
})

describe('本人协议目录版本错配', () => {
  it('明确提示不一致，刷新一致后仅手动确认新版', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    const updated = { ...initial, documents: initial.documents.map(row => row.businessType === 'privacy_policy' ? { ...row, version: 4 } : row) }
    api.getMyConsents.mockResolvedValue(updated)
    signIn()
    await panel.refresh(true)
    expect(state.error).toMatch(/版本.*刷新/)
    expect(panel.selectable(published.documents[1], true)).toBe(false)
    const newest = { ...published.documents[1], version: 4, pdfPath: '/v1/agreements/privacy_policy/pdf' }
    api.getPublishedAgreements.mockResolvedValue({ ...published, documents: [published.documents[0], newest] })
    await panel.refresh(true)
    expect(state.error).toBe('')
    expect(panel.selectable(newest, true)).toBe(true)
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
    api.confirmMyConsent.mockResolvedValue(updated)
    state.checked.privacy_policy = 4
    await panel.submit()
    expect(api.confirmMyConsent).toHaveBeenCalledExactlyOnceWith({ businessType: 'privacy_policy', version: 4, confirmed: true })
  })

  it('公开目录缺失或刷新后版本持续不一致时保留提示且禁止提交', async () => {
    const { state, panel, api, initial, signIn } = fixture()
    api.getPublishedAgreements.mockResolvedValue({ ...published, documents: [published.documents[0]] })
    api.getMyConsents.mockResolvedValue(initial)
    signIn()
    await panel.refresh(true)
    expect(state.error).toMatch(/版本.*刷新/)
    api.getPublishedAgreements.mockResolvedValue({ ...published, documents: [published.documents[0], { ...published.documents[1], version: 3 }] })
    await panel.refresh(true)
    expect(state.error).toMatch(/版本.*刷新/)
    expect(state.checked).toEqual({})
    expect(panel.selectable(state.published[1], true)).toBe(false)
    expect(api.confirmMyConsent).not.toHaveBeenCalled()
  })
})
