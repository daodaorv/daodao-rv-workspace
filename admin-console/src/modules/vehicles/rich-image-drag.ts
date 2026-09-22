// Only move an existing image inside its own editor; never import dragged HTML.
export function createRichImageDrag() {
  let image: HTMLImageElement | null = null
  let source: HTMLElement | null = null
  function end() { image = null; source = null }
  function start(event: DragEvent) {
    end()
    if (!(event.target instanceof HTMLImageElement) || !(event.currentTarget instanceof HTMLElement)) return
    image = event.target
    source = event.currentTarget
    if (event.dataTransfer) { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', '移动图片') }
  }
  function over(event: DragEvent) { if (image && source === event.currentTarget) event.preventDefault() }
  function drop(event: DragEvent, sync: () => void) {
    if (!image || !source || source !== event.currentTarget) { end(); return }
    event.preventDefault()
    const doc = document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null; caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }
    let range = doc.caretRangeFromPoint?.(event.clientX, event.clientY)
    if (!range) { const point = doc.caretPositionFromPoint?.(event.clientX, event.clientY); if (point) { range = doc.createRange(); range.setStart(point.offsetNode, point.offset); range.collapse(true) } }
    if (range && source.contains(range.startContainer) && !image.contains(range.startContainer)) {
      const oldParent = image.parentElement
      range.insertNode(image)
      if (oldParent && oldParent !== source && oldParent.tagName === 'P' && !oldParent.textContent?.trim() && !oldParent.querySelector('img,video,br')) oldParent.remove()
      sync()
    }
    end()
  }
  return { start, over, drop, end }
}
