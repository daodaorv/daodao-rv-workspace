import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { effectScope, ref, nextTick } from 'vue'

const mocks = vi.hoisted(() => ({
  uploadAdminVehicleAsset: vi.fn(),
  createVehicleMediaUploadSession: vi.fn(),
  uploadVehicleDraftMedia: vi.fn(),
}))

vi.mock('@/api/vehicles', () => ({
  uploadAdminVehicleAsset: mocks.uploadAdminVehicleAsset,
  createVehicleMediaUploadSession: mocks.createVehicleMediaUploadSession,
  uploadVehicleDraftMedia: mocks.uploadVehicleDraftMedia
}))

vi.mock('element-plus', () => ({
  ElMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

import { useRichTextEditor, useVehicleDraftMediaUpload } from '../src/modules/vehicles/composables/use-rich-text-editor'

function makeFile(name: string): File {
  return new File([''], name, { type: 'image/png' })
}

function makeUploadEvent(files: File[]): Event {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  return { target: input } as unknown as Event
}

/** Controllable upload promise — resolve on demand to simulate network latency. */
function makeControllableUpload(): { promise: Promise<{ assetId: string, url: string }>, resolve: (v: { assetId: string, url: string }) => void } {
  let resolveFn!: (v: { assetId: string, url: string }) => void
  const promise = new Promise<{ assetId: string, url: string }>((resolve) => { resolveFn = resolve })
  return { promise, resolve: resolveFn }
}

describe('useRichTextEditor session guard', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
    mocks.uploadAdminVehicleAsset.mockReset()
    mocks.createVehicleMediaUploadSession.mockReset()
    mocks.uploadVehicleDraftMedia.mockReset()
  })

  afterEach(() => {
    scope.stop()
  })

  it('old session finally does not decrement new session upload count', async () => {
    await scope.run(async () => {
      const visible = ref(false)
      const field = ref('')
      const draftKey = ref('brand-A')

      const { uploading, handleUpload } = useRichTextEditor({ field, visible, draftKey, upload: (file) => mocks.uploadAdminVehicleAsset(file) })

      // Open editor → session 1
      visible.value = true
      await nextTick()

      // Start upload A (1 file)
      const uploadA = makeControllableUpload()
      mocks.uploadAdminVehicleAsset.mockReturnValueOnce(uploadA.promise)
      const promiseA = handleUpload(makeUploadEvent([makeFile('a.png')]))

      // A is pending, uploadCount = 1
      expect(uploading.value).toBe(true)

      // Switch draft → startSession (session 2, uploadCount reset to 0)
      draftKey.value = 'brand-B'
      await nextTick()
      expect(uploading.value).toBe(false)

      // Start upload B (1 file) in session 2
      const uploadB = makeControllableUpload()
      mocks.uploadAdminVehicleAsset.mockReturnValueOnce(uploadB.promise)
      const promiseB = handleUpload(makeUploadEvent([makeFile('b.png')]))

      // B is pending, uploadCount = 1
      expect(uploading.value).toBe(true)

      // Resolve A — old session, should not touch current uploadCount
      uploadA.resolve({ assetId: 'asset-a', url: 'https://example.com/a.png' })
      await promiseA
      expect(uploading.value).toBe(true)

      // Resolve B — current session, decrements
      uploadB.resolve({ assetId: 'asset-b', url: 'https://example.com/b.png' })
      await promiseB
      expect(uploading.value).toBe(false)
    })
  })

  it('same-session concurrent uploads both decrement correctly', async () => {
    await scope.run(async () => {
      const visible = ref(false)
      const field = ref('')

      const { uploading, handleUpload } = useRichTextEditor({ field, visible, upload: (file) => mocks.uploadAdminVehicleAsset(file) })

      visible.value = true
      await nextTick()

      // Start two uploads in the same session
      const uploadA = makeControllableUpload()
      const uploadB = makeControllableUpload()
      mocks.uploadAdminVehicleAsset.mockReturnValueOnce(uploadA.promise)
      mocks.uploadAdminVehicleAsset.mockReturnValueOnce(uploadB.promise)

      const promiseA = handleUpload(makeUploadEvent([makeFile('a.png')]))
      const promiseB = handleUpload(makeUploadEvent([makeFile('b.png')]))

      // Both pending, uploadCount = 2
      expect(uploading.value).toBe(true)

      // Resolve A — one still pending
      uploadA.resolve({ assetId: 'asset-a', url: 'https://example.com/a.png' })
      await promiseA
      expect(uploading.value).toBe(true)

      // Resolve B — all done
      uploadB.resolve({ assetId: 'asset-b', url: 'https://example.com/b.png' })
      await promiseB
      expect(uploading.value).toBe(false)
    })
  })

  it('closing drawer resets upload count and invalidates pending uploads', async () => {
    await scope.run(async () => {
      const visible = ref(false)
      const field = ref('')

      const { uploading, handleUpload } = useRichTextEditor({ field, visible, upload: (file) => mocks.uploadAdminVehicleAsset(file) })

      visible.value = true
      await nextTick()

      // Start upload A (2 files, sequential)
      const upload1 = makeControllableUpload()
      const upload2 = makeControllableUpload()
      mocks.uploadAdminVehicleAsset.mockReturnValueOnce(upload1.promise)
      mocks.uploadAdminVehicleAsset.mockReturnValueOnce(upload2.promise)

      const promiseA = handleUpload(makeUploadEvent([makeFile('a1.png'), makeFile('a2.png')]))
      expect(uploading.value).toBe(true)

      // Close drawer while uploads pending → endSession resets uploadCount
      visible.value = false
      await nextTick()
      expect(uploading.value).toBe(false)

      // Resolve uploads — should be no-ops for uploadCount
      upload1.resolve({ assetId: 'asset-a1', url: 'https://example.com/a1.png' })
      upload2.resolve({ assetId: 'asset-a2', url: 'https://example.com/a2.png' })
      await promiseA
      expect(uploading.value).toBe(false)
    })
  })
})

describe('useVehicleDraftMediaUpload', () => {
  let scope: ReturnType<typeof effectScope>

  beforeEach(() => {
    scope = effectScope()
    mocks.createVehicleMediaUploadSession.mockReset()
    mocks.uploadVehicleDraftMedia.mockReset()
  })

  afterEach(() => {
    scope.stop()
  })

  it('reuses one image session, creates a separate video session, and returns only successful session ids', async () => {
    await scope.run(async () => {
      const visible = ref(true)
      const draftKey = ref('brand-model-a')
      mocks.createVehicleMediaUploadSession
        .mockResolvedValueOnce({ sessionId: 'session-image', expiresAt: '2026-10-11T00:00:00.000Z', status: 'draft' })
        .mockResolvedValueOnce({ sessionId: 'session-video', expiresAt: '2026-10-11T00:00:00.000Z', status: 'draft' })
      mocks.uploadVehicleDraftMedia.mockImplementation(async (sessionId: string, file: File) => ({
        assetId: `${sessionId}-${file.name}`,
        url: `https://media.example.com/${file.name}`,
        sessionId
      }))

      const media = useVehicleDraftMediaUpload({ domain: 'vehicle-models', visible, draftKey })
      const first = await Promise.all([
        media.upload(makeFile('first.png'), 'image'),
        media.upload(makeFile('second.png'), 'image')
      ])
      const video = await media.upload(makeFile('walkthrough.mp4'), 'video')

      expect(first).toHaveLength(2)
      expect(video.sessionId).toBe('session-video')
      expect(mocks.createVehicleMediaUploadSession).toHaveBeenCalledTimes(2)
      expect(mocks.createVehicleMediaUploadSession).toHaveBeenNthCalledWith(1, 'vehicle-models', 'image')
      expect(mocks.createVehicleMediaUploadSession).toHaveBeenNthCalledWith(2, 'vehicle-models', 'video')
      expect(mocks.uploadVehicleDraftMedia).toHaveBeenCalledTimes(3)
      expect(media.getSessionIds()).toEqual(['session-image', 'session-video'])
    })
  })

  it('does not upload an asset if the draft closes while creating its session', async () => {
    await scope.run(async () => {
      const visible = ref(true)
      const draftKey = ref('new-vehicle')
      let resolveSession!: (value: { sessionId: string; expiresAt: string; status: 'draft' }) => void
      mocks.createVehicleMediaUploadSession.mockReturnValueOnce(new Promise(resolve => { resolveSession = resolve }))

      const media = useVehicleDraftMediaUpload({ domain: 'vehicles', visible, draftKey })
      const pending = media.upload(makeFile('pending.png'), 'image').catch(() => undefined)
      visible.value = false
      await nextTick()
      resolveSession({ sessionId: 'stale-session', expiresAt: '2026-10-11T00:00:00.000Z', status: 'draft' })
      await pending

      expect(mocks.uploadVehicleDraftMedia).not.toHaveBeenCalled()
      expect(media.getSessionIds()).toEqual([])
    })
  })
})
