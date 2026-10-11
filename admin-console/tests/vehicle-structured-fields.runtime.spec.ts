import { createApp, h, nextTick, reactive, computed, ref } from 'vue'
import ElementPlus from 'element-plus'
import VehicleStructuredFields from '@/modules/vehicles/components/VehicleStructuredFields.vue'
import { afterEach } from 'vitest'

afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

function mountWithBrandModelSync() {
  const source = reactive({ fuelType: '', transmission: '', features: [] as string[], parameters: {} as Record<string, unknown> })
  const draftKey = ref('brand-model')
  const errors: unknown[] = []
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      const structuredDraft = computed({
        get: () => ({ ...source.parameters, fuelType: source.fuelType, transmission: source.transmission, features: source.features, layouts: source.parameters.layouts ?? [], equipment: source.parameters.equipment ?? [], berths: source.parameters.berths ?? [] }),
        set: (value: Record<string, unknown>) => {
          const { features, fuelType, transmission, ...parameters } = value
          source.fuelType = typeof fuelType === 'string' ? fuelType : ''
          source.transmission = typeof transmission === 'string' ? transmission : ''
          source.features = Array.isArray(features) ? features as string[] : []
          source.parameters = parameters
        }
      })
      return () => h(VehicleStructuredFields, { modelValue: structuredDraft.value, draftKey: draftKey.value, 'onUpdate:modelValue': (value: Record<string, unknown>) => { structuredDraft.value = value } })
    }
  })
  app.config.errorHandler = error => errors.push(error)
  app.use(ElementPlus).mount(host)
  return { app, host, source, draftKey, errors }
}

it('adds a custom layout without triggering recursive updates', async () => {
  const mounted = mountWithBrandModelSync()
  try {
    const input = mounted.host.querySelector<HTMLInputElement>('input[placeholder="自定义上装布局"]')!
    input.value = 'L 型卡座'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    const addButton = Array.from(mounted.host.querySelectorAll('button')).find(button => button.textContent?.trim() === '添加')!
    addButton.click()
    await nextTick()
    await nextTick()
    expect(mounted.errors).toEqual([])
    expect(mounted.source.parameters.layouts).toEqual(['L 型卡座'])
    expect(mounted.host.textContent).toContain('L 型卡座')
  } finally {
    mounted.app.unmount()
    mounted.host.remove()
  }
})

it('keeps a custom layout available after it is unchecked', async () => {
  const mounted = mountWithBrandModelSync()
  try {
    const input = mounted.host.querySelector<HTMLInputElement>('input[placeholder="自定义上装布局"]')!
    input.value = '可重选布局'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    Array.from(mounted.host.querySelectorAll('button')).find(button => button.textContent?.trim() === '添加')!.click()
    await nextTick()
    const customCheckbox = Array.from(mounted.host.querySelectorAll('label')).find(label => label.textContent?.includes('可重选布局'))?.querySelector('input') as HTMLInputElement
    customCheckbox.click()
    await nextTick()
    expect(mounted.host.textContent).toContain('可重选布局')
    expect(mounted.errors).toEqual([])
  } finally {
    mounted.app.unmount()
    mounted.host.remove()
  }
})
