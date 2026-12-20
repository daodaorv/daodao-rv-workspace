import { request } from './http'

interface RatingReplyResult {
  id: string
  replyContent: string
  replyCreatedAt: string
}

export function replyRating(id: string, replyContent: string) {
  return request<RatingReplyResult>(`/admin/v1/ratings/${encodeURIComponent(id)}/reply`, {
    method: 'PATCH',
    body: JSON.stringify({ replyContent })
  })
}
