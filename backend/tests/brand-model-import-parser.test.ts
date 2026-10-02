import { describe, expect, it } from 'vitest'
import * as XLSX from '@e965/xlsx'
import { parseWorkbook } from '../src/routes/admin-brand-models.js'

function workbookBuffer(bookType: 'xlsx' | 'xls') {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet([
    ['品牌', '型号', '车型'],
    ['测试品牌', '测试车型', 'motorhome']
  ])
  XLSX.utils.book_append_sheet(workbook, sheet, 'Sheet1')
  return XLSX.write(workbook, { type: 'buffer', bookType }) as Buffer
}

describe('品牌车型工作簿导入解析', () => {
  it.each(['xlsx', 'xls'] as const)('读取 %s 中文表头和数据行', format => {
    expect(parseWorkbook(workbookBuffer(format))).toEqual([
      ['品牌', '型号', '车型'],
      ['测试品牌', '测试车型', 'motorhome']
    ])
  })
})
