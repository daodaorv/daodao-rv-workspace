import { createApp, h, nextTick, reactive } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import RichContentEditor from '@/shared/components/RichContentEditor.vue'

type UploadResult = { assetId: string; url: string }
type UploadFn = (file: File, kind: 'image' | 'video') => Promise<UploadResult>

const flush = async () => {
  await nextTick()
  await Promise.resolve()
  await nextTick()
}

function makeFile(name: string, type: string): File {
  return new File(['media'], name, { type })
}

function findToolbarButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = Array.from(host.querySelectorAll('button')).find(item => item.textContent?.trim() === label)
  if (!button) throw new Error(`toolbar button not found: ${label}`)
  return button as HTMLButtonElement
}

async function dispatchFile(host: HTMLElement, kind: 'image' | 'video', file: File): Promise<void> {
  const input = host.querySelector<HTMLInputElement>(`input[type="file"][accept="${kind}/*"]`)
  if (!input) throw new Error(`${kind} file input not found`)
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  input.dispatchEvent(new Event('change', { bubbles: true }))
  await flush()
}

function mountEditor(options: {
  modelValue?: string
  visible?: boolean
  draftKey?: string
  upload?: UploadFn
  mediaEnabled?: boolean
  disabled?: boolean
  onUploading?: (value: boolean) => void
} = {}) {
  const state = reactive({
    modelValue: options.modelValue ?? '<p>原始内容</p>',
    visible: options.visible ?? true,
    draftKey: options.draftKey ?? 'draft-a',
    upload: options.upload as UploadFn | undefined,
    disabled: options.disabled ?? false
  })
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      return () => h(RichContentEditor, {
        modelValue: state.modelValue,
        visible: state.visible,
        draftKey: state.draftKey,
        upload: state.upload,
        mediaEnabled: options.mediaEnabled,
        disabled: state.disabled,
        'onUpdate:modelValue': (value: string) => { state.modelValue = value },
        onUploading: options.onUploading
      })
    }
  })
  app.use(ElementPlus)
  app.mount(host)
  return { app, host, state }
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('RichContentEditor media interaction', () => {
  it('locks editing and toolbar commands during save, then restores editing', async () => {
    const mounted = mountEditor({ modelValue: '<p>已提交内容</p>' })
    try {
      mounted.state.disabled = true
      await flush()
      const editor = mounted.host.querySelector<HTMLElement>('.rich-editor__content')!
      expect(editor.getAttribute('contenteditable')).toBe('false')
      expect(findToolbarButton(mounted.host, '加粗').disabled).toBe(true)
      expect(findToolbarButton(mounted.host, '清空').disabled).toBe(true)
      expect(mounted.host.querySelector<HTMLInputElement>('input[type="color"]')!.disabled).toBe(true)
      editor.innerHTML = '<p>保存中意外输入</p>'
      editor.dispatchEvent(new Event('input', { bubbles: true }))
      await flush()
      expect(mounted.state.modelValue).toBe('<p>已提交内容</p>')

      mounted.state.disabled = false
      await flush()
      expect(editor.getAttribute('contenteditable')).toBe('true')
      expect(findToolbarButton(mounted.host, '加粗').disabled).toBe(false)
      editor.innerHTML = '<p>保存结束后继续编辑</p>'
      editor.dispatchEvent(new Event('input', { bubbles: true }))
      await flush()
      expect(mounted.state.modelValue).toBe('<p>保存结束后继续编辑</p>')
    } finally {
      mounted.app.unmount()
    }
  })

  it('prevents media uploads while saving and resumes uploads after save ends', async () => {
    const upload = vi.fn<UploadFn>(async (_file, kind) => ({ assetId: `asset-${kind}`, url: `https://media.test/${kind}.png` }))
    const mounted = mountEditor({ upload, disabled: true })
    try {
      expect(findToolbarButton(mounted.host, '图片').disabled).toBe(true)
      expect(findToolbarButton(mounted.host, '视频').disabled).toBe(true)
      expect(mounted.host.querySelector<HTMLInputElement>('input[type="file"][accept="image/*"]')!.disabled).toBe(true)
      await dispatchFile(mounted.host, 'image', makeFile('during-save.png', 'image/png'))
      await dispatchFile(mounted.host, 'video', makeFile('during-save.mp4', 'video/mp4'))
      expect(upload).not.toHaveBeenCalled()
      expect(mounted.state.modelValue).not.toContain('data-asset-id=')

      mounted.state.disabled = false
      await flush()
      await dispatchFile(mounted.host, 'image', makeFile('after-save.png', 'image/png'))
      expect(mounted.state.modelValue).toContain('data-asset-id="asset-image"')
    } finally {
      mounted.app.unmount()
    }
  })

  it('uploads an image from the toolbar and inserts its asset id into the document', async () => {
    const upload = vi.fn<UploadFn>(async (_file, kind) => ({ assetId: `asset-${kind}`, url: `https://media.test/${kind}.png` }))
    const mounted = mountEditor({ upload })
    try {
      findToolbarButton(mounted.host, '图片').click()
      await dispatchFile(mounted.host, 'image', makeFile('photo.png', 'image/png'))

      expect(upload).toHaveBeenCalledWith(expect.any(File), 'image')
      expect(mounted.state.modelValue).toContain('data-asset-id="asset-image"')
      expect(mounted.state.modelValue).toContain('https://media.test/image.png')
    } finally {
      mounted.app.unmount()
    }
  })

  it('uploads a video from the toolbar and inserts a video node', async () => {
    const upload = vi.fn<UploadFn>(async (_file, kind) => ({ assetId: `asset-${kind}`, url: `https://media.test/${kind}.mp4` }))
    const mounted = mountEditor({ upload })
    try {
      findToolbarButton(mounted.host, '视频').click()
      await dispatchFile(mounted.host, 'video', makeFile('clip.mp4', 'video/mp4'))

      expect(upload).toHaveBeenCalledWith(expect.any(File), 'video')
      expect(mounted.state.modelValue).toContain('<video')
      expect(mounted.state.modelValue).toContain('data-asset-id="asset-video"')
      expect(mounted.state.modelValue).toContain('https://media.test/video.mp4')
    } finally {
      mounted.app.unmount()
    }
  })

  it('uses a upload function supplied after the editor is mounted', async () => {
    const mounted = mountEditor()
    try {
      const upload = vi.fn<UploadFn>(async () => ({ assetId: 'asset-late', url: 'https://media.test/late.png' }))
      mounted.state.upload = upload
      await flush()

      findToolbarButton(mounted.host, '图片').click()
      await dispatchFile(mounted.host, 'image', makeFile('late.png', 'image/png'))

      expect(upload).toHaveBeenCalledTimes(1)
      expect(mounted.state.modelValue).toContain('data-asset-id="asset-late"')
    } finally {
      mounted.app.unmount()
    }
  })

  it('keeps existing content when media upload fails', async () => {
    const upload = vi.fn<UploadFn>(async () => { throw new Error('上传失败') })
    const mounted = mountEditor({ modelValue: '<p>必须保留的内容</p>', upload })
    try {
      findToolbarButton(mounted.host, '图片').click()
      await dispatchFile(mounted.host, 'image', makeFile('broken.png', 'image/png'))

      expect(upload).toHaveBeenCalledTimes(1)
      expect(mounted.state.modelValue).toContain('必须保留的内容')
      expect(mounted.state.modelValue).not.toContain('data-asset-id=')
    } finally {
      mounted.app.unmount()
    }
  })

  it('does not write a pending upload into a different draft session', async () => {
    let resolveUpload!: (result: UploadResult) => void
    const upload = vi.fn<UploadFn>(() => new Promise(resolve => { resolveUpload = resolve }))
    const mounted = mountEditor({ modelValue: '<p>旧草稿</p>', upload, draftKey: 'draft-a' })
    try {
      findToolbarButton(mounted.host, '图片').click()
      const pending = dispatchFile(mounted.host, 'image', makeFile('old.png', 'image/png'))
      await flush()

      mounted.state.draftKey = 'draft-b'
      mounted.state.modelValue = '<p>新草稿</p>'
      await flush()
      resolveUpload({ assetId: 'asset-old', url: 'https://media.test/old.png' })
      await pending

      expect(mounted.state.modelValue).toBe('<p>新草稿</p>')
      expect(mounted.state.modelValue).not.toContain('asset-old')
    } finally {
      mounted.app.unmount()
    }
  })

  it('stops a multi-file upload when the editor session closes', async () => {
    let resolveFirst!: (result: UploadResult) => void
    const upload = vi.fn<UploadFn>(() => new Promise(resolve => { resolveFirst = resolve }))
    const mounted = mountEditor({ upload })
    try {
      const input = mounted.host.querySelector<HTMLInputElement>('input[type="file"][accept="image/*"]')!
      findToolbarButton(mounted.host, '图片').click()
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [makeFile('one.png', 'image/png'), makeFile('two.png', 'image/png')]
      })
      const uploadPromise = (async () => {
        input.dispatchEvent(new Event('change', { bubbles: true }))
        await flush()
      })()

      mounted.state.visible = false
      await flush()
      resolveFirst({ assetId: 'asset-one', url: 'https://media.test/one.png' })
      await uploadPromise

      expect(upload).toHaveBeenCalledTimes(1)
      expect(mounted.state.modelValue).not.toContain('asset-one')
    } finally {
      mounted.app.unmount()
    }
  })

  it('reports an idle uploading state when a new editor session mounts', async () => {
    const statuses: boolean[] = []
    const mounted = mountEditor({ onUploading: value => statuses.push(value) })
    try {
      await flush()
      expect(statuses).toContain(false)
    } finally {
      mounted.app.unmount()
    }
  })

  it('hides inline media controls when media editing is disabled', async () => {
    const mounted = mountEditor({ mediaEnabled: false })
    try {
      await flush()
      expect(Array.from(mounted.host.querySelectorAll('button')).some(button => button.textContent?.trim() === '图片')).toBe(false)
      expect(Array.from(mounted.host.querySelectorAll('button')).some(button => button.textContent?.trim() === '视频')).toBe(false)
      expect(mounted.host.querySelectorAll('input[type="file"]').length).toBe(0)
      expect(mounted.host.textContent).toContain('加粗')
    } finally {
      mounted.app.unmount()
    }
  })
})
