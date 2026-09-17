import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import SignaturePad from '../src/modules/fulfillment/AcceptanceSignaturePad.vue'
import { request } from '../src/api/http'

vi.mock('../src/api/http', () => ({ request: vi.fn() }))
let app: App | undefined
afterEach(() => { app?.unmount(); document.body.innerHTML = ''; vi.restoreAllMocks(); vi.mocked(request).mockReset() })
async function mount() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ clearRect:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn() } as unknown as CanvasRenderingContext2D)
  const host = document.createElement('div'); document.body.append(host)
  const signed = vi.fn()
  app = createApp(SignaturePad, { path:'/acceptance/sign',version:2,contentHash:'a'.repeat(64),onSigned:signed })
  app.component('ElButton', defineComponent({ props:['disabled','loading'], setup: (props,{slots}) => () => h('button',{disabled:props.disabled||props.loading},slots.default?.()) }))
  app.component('ElCheckbox', defineComponent({ props:['modelValue','disabled'],emits:['update:modelValue'],setup:(props,{emit})=>()=>h('input',{type:'checkbox',checked:props.modelValue,disabled:props.disabled,onChange:(e:Event)=>emit('update:modelValue',(e.target as HTMLInputElement).checked)}) }))
  app.mount(host); await nextTick()
  const canvas = host.querySelector('canvas')!
  canvas.setPointerCapture = vi.fn()
  vi.spyOn(canvas,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:600,height:240} as DOMRect)
  const dispatch = (type:string,x:number,y:number) => { const event=new MouseEvent(type,{clientX:x,clientY:y,bubbles:true});Object.defineProperty(event,'pointerId',{value:1});canvas.dispatchEvent(event) }
  const draw = async () => { dispatch('pointerdown',20,20);for(let i=1;i<15;i++)dispatch('pointermove',20+i*10,20+(i%3)*20);dispatch('pointerup',180,50);host.querySelector('input')!.click();await nextTick() }
  return {host,signed,draw,dispatch,submit:()=>host.querySelectorAll('button')[1]!}
}
describe('验收签字板交互',()=>{
  it('保存失败保留同一笔迹，重试成功才清除并通知订单页面',async()=>{
    const pad=await mount();expect(pad.submit().disabled).toBe(true)
    await pad.draw()
    vi.mocked(request).mockRejectedValueOnce(new Error('网络中断')).mockResolvedValueOnce({status:'completed'})
    pad.submit().click();await new Promise(resolve=>setTimeout(resolve,0));await nextTick()
    expect(pad.host.textContent).toContain('网络中断');expect(pad.signed).not.toHaveBeenCalled()
    const firstBody=vi.mocked(request).mock.calls[0]![1]!.body
    pad.submit().click();await new Promise(resolve=>setTimeout(resolve,0));await nextTick()
    expect(vi.mocked(request).mock.calls[1]![1]!.body).toBe(firstBody)
    expect(pad.signed).toHaveBeenCalledOnce();expect(pad.submit().disabled).toBe(true)
  })
  it('中断签字不能继续提交旧笔迹',async()=>{
    const pad=await mount();await pad.draw();expect(pad.submit().disabled).toBe(false)
    pad.dispatch('pointercancel',0,0);await nextTick()
    expect(pad.submit().disabled).toBe(true);expect(pad.host.textContent).toContain('签字被中断')
    expect(request).not.toHaveBeenCalled()
  })
})
