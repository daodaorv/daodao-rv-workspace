export type AgreementType = 'user_agreement' | 'privacy_policy'
export type AgreementStatus = 'unpublished' | 'required' | 'confirmed' | 'updated' | 'reconfirm'
export type PublishedDocument = { businessType: AgreementType; title: string; version: number | null; pdfPath: string | null }
type ConsentDocument = { businessType: AgreementType; version: number | null; status: AgreementStatus }
type ConsentRecord = { businessType: AgreementType; version: number; action: string; confirmedAt: string; source: string }
type MyConsents = { documents: ConsentDocument[]; records: ConsentRecord[] }
export type ConsentApi = {
  getPublishedAgreements(): Promise<{ documents: PublishedDocument[]; consentRecordingEnabled?: boolean }>
  getMyConsents(): Promise<MyConsents>
  confirmMyConsent(input: { businessType: AgreementType; version: number; confirmed: true }): Promise<MyConsents>
}

export const agreementTitles = { user_agreement: '服务协议', privacy_policy: '隐私政策' }
export const statusLabels = { unpublished: '尚未发布', required: '待确认', confirmed: '已确认', updated: '已更新，可查看新版', reconfirm: '重大更新，需重新确认' }
export const sourceLabels: Record<string, string> = { miniprogram: '小程序', admin: 'PC 管理端', ops: '移动管理端' }
export const privacyHelp = '微信授权可在微信小程序右上角「…」→「设置」中管理。有关隐私或撤回同意的请求，请通过叨叨房车小程序「我的 → 联系客服」办理。'
const versionMismatch = '协议正文与本人记录的版本不一致，请刷新协议信息，核对最新正文后重新勾选。'
const directoryUnavailable = '暂时无法读取协议目录，请重试。'
const recordingUnknown = '暂时无法确认协议同意记录功能是否开启，请重试。'
type ConsentSelections = Partial<Record<AgreementType, number>>

export function createLoginConsentIntent(panel: () => { selections(): ConsentSelections; clearSelections(): void } | null) {
  let revision = 0
  return {
    clear() {
      revision++
      panel()?.clearSelections()
    },
    capture() {
      const generation = revision
      return { selected: panel()?.selections() ?? {}, current: () => generation === revision }
    },
  }
}

export function consentPanelState() {
  return {
    published: [] as PublishedDocument[], documents: [] as ConsentDocument[], records: [] as ConsentRecord[],
    checked: {} as ConsentSelections, busy: false, error: '', loaded: false,
    recordingEnabled: undefined as boolean | undefined,
  }
}

export function createConsentPanel(state: ReturnType<typeof consentPanelState>, loadApi: () => Promise<ConsentApi>, account: () => string) {
  let revision = 0
  let viewAccount = ''

  function reset() {
    revision++
    viewAccount = ''
    Object.assign(state, consentPanelState())
  }

  function apply(response: MyConsents) {
    state.documents = response.documents
    state.records = response.records
    state.loaded = true
  }

  async function readDirectory(api: ConsentApi, current: () => boolean) {
    const response = await api.getPublishedAgreements().catch(() => null)
    if (!current()) return
    if (response) state.published = response.documents
    const enabled = response?.consentRecordingEnabled
    state.recordingEnabled = typeof enabled === 'boolean' ? enabled : undefined
    if (state.recordingEnabled === true) return
    state.documents = []
    state.records = []
    state.loaded = false
    state.error = response ? (enabled === false ? '' : recordingUnknown) : directoryUnavailable
  }

  function matchingVersion(type: AgreementType) {
    const published = state.published.find(row => row.businessType === type)
    const own = state.documents.find(row => row.businessType === type)
    return !!published && !!own && published.version === own.version &&
      (published.version === null ? !published.pdfPath : !!published.pdfPath)
  }

  function hasVersionMismatch() {
    return state.loaded && (Object.keys(agreementTitles) as AgreementType[]).some(type => !matchingVersion(type))
  }

  async function refresh(personal: boolean) {
    reset()
    const generation = revision
    const identity = account()
    if (personal) viewAccount = identity
    const current = () => generation === revision && (!personal || account() === identity)
    state.busy = true
    try {
      const api = await loadApi()
      if (!current()) return
      await readDirectory(api, current)
      if (!current() || !personal || !identity || state.recordingEnabled !== true) return
      const own = await api.getMyConsents()
      if (!current()) return
      apply(own)
      if (hasVersionMismatch()) state.error = versionMismatch
    } catch {
      if (current()) state.error = '暂时无法读取全部协议信息，请重试。'
    } finally {
      if (generation === revision) state.busy = false
    }
  }

  async function submit(selections = { ...state.checked }, expectedLoginAccount?: string, intentIsCurrent = () => true) {
    const identity = account()
    const afterLogin = expectedLoginAccount !== undefined
    if (identity !== (afterLogin ? expectedLoginAccount : viewAccount)) {
      if (!afterLogin) await refresh(true)
      return ''
    }
    if (!intentIsCurrent() || state.busy || !identity) return ''
    if (!afterLogin && (state.recordingEnabled !== true || !Object.keys(selections).length)) return ''
    const generation = revision
    const activeView = () => generation === revision && account() === identity
    const current = () => activeView() && intentIsCurrent()
    state.busy = true
    state.error = ''
    let changed = false
    let failed = false
    try {
      const api = await loadApi()
      if (!current()) return ''
      await readDirectory(api, current)
      if (!current() || state.recordingEnabled !== true) return ''
      let own = await api.getMyConsents()
      if (!current()) return ''
      apply(own)
      for (const businessType of Object.keys(selections) as AgreementType[]) {
        if (!current()) return ''
        const version = selections[businessType]
        const document = own.documents.find(item => item.businessType === businessType)
        delete state.checked[businessType]
        if (version == null || document?.version !== version || !matchingVersion(businessType)) {
          changed = true
          continue
        }
        if (document.status !== 'required' && document.status !== 'reconfirm') continue
        try {
          own = await api.confirmMyConsent({ businessType, version, confirmed: true })
          if (current()) apply(own)
        } catch {
          if (!current()) return ''
          failed = true
          try {
            own = await api.getMyConsents()
            if (!current()) return ''
            apply(own)
            changed ||= own.documents.find(item => item.businessType === businessType)?.version !== version
          } catch {
            break
          }
        }
      }
      if (changed && current()) {
        await readDirectory(api, current)
      }
    } catch {
      failed = true
      if (current() && state.recordingEnabled === true) {
        try {
          const api = await loadApi()
          if (!current()) return ''
          const latest = await api.getMyConsents()
          if (current()) apply(latest)
        } catch { /* Keep the error visible until the next manual refresh. */ }
      } else if (current()) {
        state.error = directoryUnavailable
      }
    } finally {
      if (activeView()) {
        state.checked = {}
        state.busy = false
        if (intentIsCurrent() && state.recordingEnabled === true) {
          state.error = !afterLogin && hasVersionMismatch() ? versionMismatch : changed ? '协议版本已变化，请重新阅读新版并勾选确认。' : failed ? '部分协议可能未确认，请刷新本人同意记录后重试。' : ''
        }
      }
    }
    if (!current() || (afterLogin && state.recordingEnabled !== true)) return ''
    if (state.error || !afterLogin) return state.error
    const pending = state.documents.filter(item => item.status === 'required' || item.status === 'reconfirm')
    if (pending.length) return `请在「本人同意记录」阅读并确认${pending.map(item => agreementTitles[item.businessType]).join('、')}。`
    return ''
  }

  function selectable(row: PublishedDocument, personal: boolean) {
    if (row.version === null || !row.pdfPath) return false
    if (!personal) return true
    if (state.recordingEnabled !== true) return false
    const own = state.documents.find(item => item.businessType === row.businessType)
    return own?.version === row.version && (own.status === 'required' || own.status === 'reconfirm')
  }

  return { refresh, reset, submit, selectable }
}
