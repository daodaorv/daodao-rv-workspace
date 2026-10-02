import { ref, type Ref } from 'vue'
import { ElMessage } from 'element-plus'
import { uploadAdminVehicleAsset } from '@/api/vehicles'
import { normalizeRichTextHtml } from '../admin-vehicles-page-logic'
import { createRichImageDrag } from '../rich-image-drag'

interface UseRichTextEditorOptions {
  /** Reactive form field that stores the normalized HTML string. */
  field: Ref<string>
  /** Whether the editor should be visible (controls watch behavior). */
  visible?: Ref<boolean>
}

/**
 * Reusable rich-text editor logic for contenteditable-based vehicle/brand description editors.
 * Provides toolbar commands (B/I/list), inline image/video upload, cursor management,
 * and two-way sync between the contenteditable DOM and the reactive `field` string.
 */
export function useRichTextEditor(options: UseRichTextEditorOptions) {
  const editorRef = ref<HTMLElement | null>(null)
  const rangeRef = ref<Range | null>(null)
  const imageInputRef = ref<HTMLInputElement | null>(null)
  const videoInputRef = ref<HTMLInputElement | null>(null)
  const uploading = ref(false)
  const richImageDrag = createRichImageDrag()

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
      selection.addRange(rangeRef.value)
      return
    }
    const range = document.createRange()
    range.selectNodeContents(editorRef.value)
    range.collapse(false)
    selection.addRange(range)
    rangeRef.value = range.cloneRange()
  }

  function applyCommand(command: string) {
    restoreSelection()
    document.execCommand(command, false)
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
    if (rangeRef.value) {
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

  async function handleUpload(event: Event) {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    const isVideo = input.accept.includes('video')
    input.value = ''
    if (files.length === 0) {
      return
    }
    uploading.value = true
    try {
      for (const file of files) {
        const uploaded = await uploadAdminVehicleAsset(file)
        insertHtml(
          isVideo
            ? `<p><video controls src="${uploaded.url}"></video></p>`
            : `<p><img src="${uploaded.url}" alt="" /></p>`
        )
      }
      ElMessage.success(`已插入 ${files.length} 个${isVideo ? '视频' : '图片'}`)
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '素材上传失败')
    } finally {
      uploading.value = false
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
    handleUpload,
    triggerUpload
  }
}
