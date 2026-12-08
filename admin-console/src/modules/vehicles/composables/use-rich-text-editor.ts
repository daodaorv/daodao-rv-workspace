import { computed, nextTick, onScopeDispose, ref, watch, type Ref } from 'vue'
import { ElMessage } from 'element-plus'
import { normalizeRichTextHtml } from '../admin-vehicles-page-logic'
import { createRichImageDrag } from '../rich-image-drag'
import { createVehicleMediaUploadSession, uploadVehicleDraftMedia } from '@/api/vehicles'

/** A new vehicle/profile can upload detail media before it has a database ID. */
export function useVehicleDraftMediaUpload(options: {
  domain: 'vehicle-models' | 'vehicles' | 'value-fees' | 'help'
  visible: Ref<boolean>
  draftKey: Ref<unknown>
}) {
  type Session = {
    request: ReturnType<typeof createVehicleMediaUploadSession>
    sessionId?: string
    hasUploads?: boolean
  }
  let sessions = new Map<'image' | 'video' | 'gallery', Session>()
  const reset = () => { sessions = new Map() }
  watch([options.visible, options.draftKey], reset, { flush: 'sync' })
  onScopeDispose(reset)

  async function upload(file: File, kind: 'image' | 'video' | 'gallery') {
    if (!options.visible.value) throw new Error('当前资料已关闭，请重新打开后上传')
    const currentSessions = sessions
    let session = currentSessions.get(kind)
    if (!session) {
      session = { request: createVehicleMediaUploadSession(options.domain, kind) }
      currentSessions.set(kind, session)
    }
    try {
      const created = await session.request
      if (currentSessions !== sessions) throw new Error('当前草稿已切换，请重新选择文件')
      session.sessionId = created.sessionId
      const uploaded = await uploadVehicleDraftMedia(created.sessionId, file)
      if (currentSessions !== sessions) throw new Error('当前草稿已切换，请重新选择文件')
      session.hasUploads = true
      return uploaded
    } catch (error) {
      // Failed session creation can be retried without retaining a rejected promise.
      if (!session.sessionId && currentSessions.get(kind) === session) currentSessions.delete(kind)
      throw error
    }
  }

  function getSessionIds() {
    return [...sessions.values()].filter(session => session.hasUploads && session.sessionId).map(session => session.sessionId!)
  }

  return { upload, getSessionIds }
}

interface UseRichTextEditorOptions {
  /** Reactive form field that stores the normalized HTML string. */
  field: Ref<string>
  /** Whether the editor should be visible (controls session lifecycle). */
  visible?: Ref<boolean>
  /** Draft identity — when this changes, the session is invalidated so
   *  stale uploads from a previous draft cannot write to the new one. */
  draftKey?: Ref<unknown>
  upload?: (file: File, kind: 'image' | 'video') => Promise<{ assetId: string; url: string }>
}

/**
 * Reusable rich-text editor logic for contenteditable-based vehicle/brand description editors.
 * Provides toolbar commands (B/I/list), inline image/video upload, cursor management,
 * and two-way sync between the contenteditable DOM and the reactive `field` string.
 *
 * Session safety: each time the editor becomes visible (or the draft identity changes),
 * `sessionId` increments.  Async upload callbacks captured before the session change
 * are invalidated by comparing their captured session id to the current one, preventing
 * stale results from polluting a different draft.
 */
export function useRichTextEditor(options: UseRichTextEditorOptions) {
  const editorRef = ref<HTMLElement | null>(null)
  const rangeRef = ref<Range | null>(null)
  const imageInputRef = ref<HTMLInputElement | null>(null)
  const videoInputRef = ref<HTMLInputElement | null>(null)
  /** Concurrent upload counter — supports multiple simultaneous uploads. */
  const uploadCount = ref(0)
  const richImageDrag = createRichImageDrag()

  /**
   * Monotonic session id.  Incremented every time the editor opens or the
   * underlying draft changes.  Async operations capture the id at start and
   * check it before writing to the DOM, so results from a previous session
   * (closed drawer / different draft) are silently discarded.
   */
  let sessionId = 0

  function startSession() {
    sessionId += 1
    rangeRef.value = null
    uploadCount.value = 0
  }

  function endSession() {
    sessionId += 1
    rangeRef.value = null
    uploadCount.value = 0
    if (editorRef.value) {
      editorRef.value.innerHTML = '<p><br></p>'
    }
  }

  // Watch visibility to manage session lifecycle.
  if (options.visible) {
    watch(options.visible, (visible) => {
      if (visible) {
        startSession()
      } else {
        endSession()
      }
    }, { flush: 'sync' })
  }

  // Watch draft identity — invalidate session when the draft changes
  // (e.g. selecting a different brand profile while the drawer stays open).
  if (options.draftKey) {
    watch(options.draftKey, () => {
      startSession()
      void nextTick(() => syncEditor())
    }, { flush: 'sync' })
  }

  // Cleanup on scope disposal (component unmount / effect teardown).
  onScopeDispose(() => {
    sessionId += 1
    uploadCount.value = 0
    rangeRef.value = null
  })

  /** True while one or more uploads are in-flight. */
  const uploading = computed(() => uploadCount.value > 0)

  function syncEditor() {
    if (!editorRef.value) {
      return
    }
    if (editorRef.value.innerHTML !== options.field.value) {
      editorRef.value.innerHTML = options.field.value || '<p><br></p>'
    }
  }

  function syncField() {
    if (!editorRef.value) {
      return
    }
    options.field.value = normalizeRichTextHtml(editorRef.value.innerHTML)
  }

  function saveSelection() {
    if (!editorRef.value) {
      return
    }
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) {
      return
    }
    const range = selection.getRangeAt(0)
    if (!editorRef.value.contains(range.commonAncestorContainer)) {
      return
    }
    rangeRef.value = range.cloneRange()
  }

  function restoreSelection() {
    if (!editorRef.value) {
      return
    }
    editorRef.value.focus()
    const selection = window.getSelection()
    if (!selection) {
      return
    }
    selection.removeAllRanges()
    if (rangeRef.value) {
      // Verify the cached range still belongs to the current editor DOM.
      if (editorRef.value.contains(rangeRef.value.commonAncestorContainer)) {
        selection.addRange(rangeRef.value)
        return
      }
      rangeRef.value = null
    }
    const range = document.createRange()
    range.selectNodeContents(editorRef.value)
    range.collapse(false)
    selection.addRange(range)
    rangeRef.value = range.cloneRange()
  }

  function applyCommand(command: string, value?: string) {
    restoreSelection()
    document.execCommand(command, false, value)
    saveSelection()
    syncField()
  }

  function clear() {
    options.field.value = ''
    rangeRef.value = null
    if (editorRef.value) {
      editorRef.value.innerHTML = '<p><br></p>'
    }
  }

  function insertHtml(html: string) {
    const editor = editorRef.value
    if (!editor) {
      return
    }
    editor.focus()
    const selection = window.getSelection()
    if (!selection) {
      return
    }
    selection.removeAllRanges()
    if (rangeRef.value && editor.contains(rangeRef.value.commonAncestorContainer)) {
      selection.addRange(rangeRef.value)
    } else {
      const initialRange = document.createRange()
      initialRange.selectNodeContents(editor)
      initialRange.collapse(false)
      selection.addRange(initialRange)
      rangeRef.value = initialRange.cloneRange()
    }
    if (selection.rangeCount === 0) {
      editor.insertAdjacentHTML('beforeend', html)
      syncField()
      return
    }
    const range = selection.getRangeAt(0)
    range.deleteContents()
    const fragment = range.createContextualFragment(html)
    const lastNode = fragment.lastChild
    range.insertNode(fragment)
    if (lastNode) {
      const nextRange = document.createRange()
      nextRange.setStartAfter(lastNode)
      nextRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(nextRange)
      rangeRef.value = nextRange.cloneRange()
    }
    syncField()
  }

  function insertMedia(kind: 'image' | 'video', id: string, url: string) {
    const media = document.createElement(kind === 'image' ? 'img' : 'video')
    media.setAttribute('data-asset-id', id)
    media.setAttribute('src', url)
    if (kind === 'video') media.setAttribute('controls', '')
    else media.setAttribute('alt', '')
    insertHtml(`<p>${media.outerHTML}</p>`)
  }

  async function handleUpload(event: Event) {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    const isVideo = input.accept.includes('video')
    input.value = ''
    if (files.length === 0) {
      return
    }

    const currentSession = sessionId
    uploadCount.value += files.length
    try {
      for (const file of files) {
        if (!options.upload) throw new Error('请先保存当前内容，再上传媒体')
        const uploaded = await options.upload(file, isVideo ? 'video' : 'image')
        // Session guard: if the editor was closed or the draft changed,
        // discard this result instead of writing to a different draft.
        if (currentSession !== sessionId) {
          break
        }
        insertMedia(isVideo ? 'video' : 'image', uploaded.assetId, uploaded.url)
      }
      if (currentSession === sessionId) {
        ElMessage.success(`已插入 ${files.length} 个${isVideo ? '视频' : '图片'}`)
      }
    } catch (error) {
      if (currentSession === sessionId) {
        ElMessage.error(error instanceof Error ? error.message : '素材上传失败')
      }
    } finally {
      // Only decrement for the files we counted IF we're still in the
      // same session. If the session changed (drawer closed / draft
      // replaced / component unmounted), endSession already reset
      // uploadCount to 0 — decrementing here would wipe out the new
      // session's concurrent upload count.
      if (currentSession === sessionId) {
        uploadCount.value = Math.max(0, uploadCount.value - files.length)
      }
    }
  }

  function triggerUpload(kind: 'image' | 'video') {
    saveSelection()
    if (kind === 'image') {
      imageInputRef.value?.click()
      return
    }
    videoInputRef.value?.click()
  }

  return {
    editorRef,
    imageInputRef,
    videoInputRef,
    uploading,
    richImageDrag,
    syncEditor,
    syncField,
    saveSelection,
    restoreSelection,
    applyCommand,
    clear,
    insertHtml,
    insertMedia,
    handleUpload,
    triggerUpload
  }
}
