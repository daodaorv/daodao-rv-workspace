import { get, post } from '@/utils/request'
export interface ReceptionEntry {
  available: boolean
  alipayContact?: { tntInstId: string; scene: string }
  publicImId?: string
  channelAccountId?: string
  mode?: 'native' | 'inbox' | 'phone' | 'workbench'
  entryLabel?: string
  hotline?: string
  serviceHours?: string
  unavailableText?: string
}
export interface ChatMessage { id: string; direction: string; content: string; createdAt: string }
export interface Consultation { id: string; subject?: string; status: string; unreadCount?: number; messages?: ChatMessage[] }
declare const my: {
  getAppIdSync(): { appId: string }
  getRunScene(options: { success: (data: { envVersion: string }) => void; fail: () => void }): void
}
declare const tt: { getEnvInfoSync(): { microapp: { appId: string; envType: string } } }
async function application() {
  let channel = '', appId = '', version = ''
  // #ifdef MP-WEIXIN
  const wxApp = uni.getAccountInfoSync?.().miniProgram
  if (wxApp) { channel = 'wechat'; appId = wxApp.appId; version = wxApp.envVersion }
  // #endif
  // #ifdef MP-ALIPAY
  if (typeof my !== 'undefined') {
    channel = 'alipay'; appId = my.getAppIdSync().appId
    version = await new Promise<string>((resolve, reject) => my.getRunScene({ success: data => resolve(data.envVersion), fail: () => reject(new Error('支付宝运行环境读取失败')) }))
  }
  // #endif
  // #ifdef MP-TOUTIAO
  if (typeof tt !== 'undefined') {
    const app = tt.getEnvInfoSync().microapp
    channel = 'douyin'; appId = app.appId; version = app.envType
  }
  // #endif
  if (!appId || !channel) throw new Error('请在小程序中打开客服入口')
  if (!['release','gray','develop','trial','production','preview','development'].includes(version)) throw new Error('暂时无法识别小程序运行环境')
  const environment = ['release','gray','production'].includes(version) ? 'production' : 'test'
  return { channel, appId, environment }
}
export const receptionEntry = async () => (await get<ReceptionEntry>('/v1/reception/entry', await application())).data
const base = '/v1/reception/conversations'
export const myConsultations = async (channelAccountId: string) => (await get<{items: Consultation[]}>(base, {channelAccountId})).data.items
export const readConsultation = async (id: string) => (await get<Consultation>(base + '/' + encodeURIComponent(id))).data
export const startConsultation = async (body: { channelAccountId: string; content: string; requestId: string; vehicleId?: string; orderId?: string }) => (await post<Consultation>(base,body)).data
export const sendConsultation = async (id: string, content: string, requestId: string) => (await post(base + '/' + encodeURIComponent(id) + '/messages',{content,requestId})).data
export async function callService() {
  try {
    const { hotline } = await receptionEntry()
    if (!hotline) throw new Error('暂未配置客服电话')
    uni.makePhoneCall({phoneNumber: hotline, fail: () => uni.showToast({title:'未能拨通客服电话',icon:'none'})})
  } catch(e) { uni.showToast({title:e instanceof Error ? e.message : '客服电话加载失败',icon:'none'}) }
}
