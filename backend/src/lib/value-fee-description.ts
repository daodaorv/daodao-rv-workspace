import { createRichContentSchema } from './rich-content.js'

// Fee descriptions reject inline media instead of silently stripping it.
export const feeDescriptionSchema = createRichContentSchema(true)
