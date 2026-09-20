import { z } from 'zod'

const point = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).strict()
export const acceptanceSignatureSchema = z.object({
  expectedVersion: z.number().int().positive(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  confirmed: z.literal(true),
  strokes: z.array(z.array(point).min(1).max(2000)).min(1).max(100)
}).strict().superRefine((value, context) => {
  const points = value.strokes.flat()
  if (points.length < 12 || points.length > 10000) context.addIssue({ code: 'custom', message: '请手写完整签名' })
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  if (Math.max(...xs) - Math.min(...xs) < 0.05 || Math.max(...ys) - Math.min(...ys) < 0.02) context.addIssue({ code: 'custom', message: '签名不能为空或仅为直线' })
})
