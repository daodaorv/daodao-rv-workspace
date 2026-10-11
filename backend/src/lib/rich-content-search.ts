import { richContentPlainText } from './rich-content.js'

/** 从统一富文本文档派生搜索字段，供 FlexSearch 或其他索引实现直接消费。 */
export function buildRichContentSearchDocument(id: string, document: unknown) {
  return { id, text: richContentPlainText(document) }
}

export function buildRichContentSearchDocuments(records: Array<{ id: string; richContent: unknown }>) {
  return records.map(record => buildRichContentSearchDocument(record.id, record.richContent))
}
