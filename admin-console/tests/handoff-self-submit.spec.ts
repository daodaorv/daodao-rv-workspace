import { expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import ElementPlus from 'element-plus'
import Form from '@/modules/value-fees/pages/HandoffExternalOrderForm.vue'

const { request, requestPartner } = vi.hoisted(() => ({request:vi.fn(), requestPartner:vi.fn()}))
vi.mock('@/api/http', () => ({request}))
vi.mock('@/api/partner-service-applications', () => ({requestPartner, PartnerSessionExpired:class extends Error {}}))

it.each([true,false])('新增服务单按身份提交同一组项目，合作商自助=%s', async self => {
  const api = self ? requestPartner : request
  api.mockReset().mockResolvedValueOnce({
    projects:[{name:'清洁',code:'clean',version:3,trigger:'on_demand',externalCents:1000,unit:'vehicle'}],
    stores:[{id:'store',name:'门店'}],partners:[]
  }).mockResolvedValueOnce({id:'order'})
  const el = document.body.appendChild(document.createElement('div'))
  const created = vi.fn()
  const app = createApp(Form,{label:'新增服务单',partner:self?{name:'合作商甲',token:'self-token'}:undefined,onCreated:created})
  app.use(ElementPlus).mount(el)
  try {
    el.querySelector('button')!.click()
    await vi.waitFor(()=>expect(document.querySelector('form input[type=checkbox]')).toBeTruthy())
    const form = document.querySelector('form')!
    expect(form.textContent?.includes('付款方类型')).toBe(!self)
    if(self) expect(form.textContent).toContain('合作商甲')
    for(const input of form.querySelectorAll<HTMLInputElement>('input:not([type])')){
      input.value='测试'
      input.dispatchEvent(new Event('input'))
    }
    form.querySelector<HTMLInputElement>('input[type=checkbox]')!.click()
    await nextTick()
    form.dispatchEvent(new Event('submit',{cancelable:true}))
    await vi.waitFor(()=>expect(created).toHaveBeenCalledOnce())
    const call = api.mock.calls[1]!
    expect(call[0]).toBe(self?'/v1/handoff-services/partner/orders':'/admin/v1/handoff-services/orders')
    const data = self ? JSON.parse(JSON.stringify(call[2])) : JSON.parse(call[1].body)
    expect(data.lines).toEqual([{code:'clean',version:3,storeId:'store'}])
    if(self) expect(data).not.toHaveProperty('payer')
    else expect(data.payer.type).toBe('temporary')
  } finally { app.unmount(); el.remove() }
})
