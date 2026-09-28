import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const page = readFileSync(resolve(process.cwd(), 'src/modules/media/MediaLibraryPage.vue'), 'utf8')

describe('媒体资源中心页面契约', () => {
  it('提供本地上传、OSS 目录、同步和删除保护入口', () => {
    expect(page).toContain('上传文件夹')
    expect(page).toContain('webkitdirectory')
    expect(page).toContain('webkitRelativePath')
    expect(page).toContain('目录索引已保留')
    expect(page).toContain('上传目录')
    expect(page).toContain('openDirectory')
    expect(page).toContain('listMediaDirectory')
    expect(page).toContain('查看 OSS 目录')
    expect(page).toContain('同步 OSS')
    expect(page).toContain('deleteMediaAsset')
  })
})
