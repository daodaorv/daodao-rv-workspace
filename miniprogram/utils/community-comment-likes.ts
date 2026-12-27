import type { Comment } from '../api/community'

type LikeResult = { isLiked: boolean; likeCount: number }
type ChangeLike = (postId: string, commentId: string) => Promise<LikeResult>

export function readCommunityViewerKey(): string {
  const token = uni.getStorageSync('token')
  if (typeof token !== 'string' || !token) return ''
  const raw = uni.getStorageSync('userInfo')
  try {
    const user = typeof raw === 'string' ? JSON.parse(raw) : raw
    return JSON.stringify([token, user?.id || user?.userId || ''])
  } catch {
    return JSON.stringify([token, ''])
  }
}

export function createCommentLikeState(options: {
  viewer: () => string
  postId: () => string
  comments: () => Comment[]
  like: ChangeLike
  unlike: ChangeLike
}) {
  let viewer = options.viewer()
  let generation = 0
  let activeLoad: Map<string, LikeResult> | undefined
  let disposed = false
  const pending = new Set<string>()

  function invalidate() {
    generation++
    activeLoad = undefined
    pending.clear()
  }

  function syncViewer() {
    const next = options.viewer()
    if (viewer === next) return false
    viewer = next
    invalidate()
    return true
  }

  function capture() {
    const epoch = generation
    const postId = options.postId()
    return () => !disposed && epoch === generation && viewer === options.viewer() && postId === options.postId()
  }

  function beginLoad() {
    const current = capture()
    const changes = new Map<string, LikeResult>()
    activeLoad = changes
    return (rows: Comment[]) => {
      if (activeLoad !== changes || !current()) return false
      activeLoad = undefined
      // The response owns membership. Only overlay acknowledgements received during this load.
      for (const row of rows) {
        for (const item of [row, ...(row.replies ?? [])]) {
          const change = changes.get(item.id)
          if (change) {
            item.isLiked = change.isLiked
            item.likeCount = change.likeCount
          }
        }
      }
      return true
    }
  }

  function find(id: string) {
    for (const comment of options.comments()) {
      if (comment.id === id) return comment
      const reply = comment.replies?.find(item => item.id === id)
      if (reply) return reply
    }
    return undefined
  }

  async function toggle(item: Comment) {
    const postId = options.postId()
    const id = item.id
    if (disposed || !postId || !viewer || viewer !== options.viewer() || pending.has(id) || find(id) !== item) return
    const epoch = generation
    const current = capture()
    pending.add(id)
    try {
      const result = await (item.isLiked ? options.unlike : options.like)(postId, id)
      if (!current()) return
      const target = find(id)
      if (!target) return
      if (typeof result?.isLiked !== 'boolean' || !Number.isSafeInteger(result.likeCount) || result.likeCount < 0) {
        throw new Error('评论点赞结果异常')
      }
      activeLoad?.set(id, { isLiked: result.isLiked, likeCount: result.likeCount })
      target.isLiked = result.isLiked
      target.likeCount = result.likeCount
    } catch (error) {
      if (current() && find(id)) throw error
    } finally {
      if (epoch === generation) pending.delete(id)
    }
  }

  return { beginLoad, capture, syncViewer, toggle, dispose() { disposed = true; invalidate() } }
}
