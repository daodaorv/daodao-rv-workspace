import { describe, expect, it } from 'vitest'
import { renderAcceptancePrint } from '../src/services/acceptance-print.js'
import { emptyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'

function fixture() {
  const content = emptyAcceptanceContent()
  content.photos = [{ assetId: 'photo1', position: 'front', remark: '<script>alert(1)</script>' }]
  content.remark = '<img src=x onerror=alert(1)>'
  return { format: 'a4' as const, taskNo: 'TASK-1', orderNo: 'ORDER-1', action: 'pickup', licensePlate: '浙A12345', version: 3, contentHash: 'a'.repeat(64), content,
    photos: { photo1: 'data:image/png;base64,aGVsbG8=' }, signatures: [{ role: 'staff', signedAt: '2026-09-17T00:00:00Z', strokes: [[{x:0.1,y:0.2},{x:0.5,y:0.8}]] }] }
}
describe('统一验收打印', () => {
  it('A4包含冻结版本、照片、签名、待签区和安全转义', () => {
    const html = renderAcceptancePrint(fixture())
    expect(html).toContain('size:A4')
    expect(html).toContain('浙A12345')
    expect(html).toContain('版本：3')
    expect(html).toContain('data:image/png;base64,aGVsbG8=')
    expect(html).toContain('<polyline points="30,24 150,96"')
    expect(html).toContain('客户签字')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<img src=x')
  })
  it('80mm摘要明确不是完整证据，不输出签字区或遗漏照片的完整单据', () => {
    const html = renderAcceptancePrint({ ...fixture(), format: 'thermal80', photos: {} })
    expect(html).toContain('80mm auto')
    expect(html).toContain('不能替代完整纸质验收单')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<polyline')
  })
  it('完整单缺照片或照片包含非图片地址必须失败', () => {
    expect(() => renderAcceptancePrint({ ...fixture(), photos: {} })).toThrow('完整验收照片未加载')
    expect(() => renderAcceptancePrint({ ...fixture(), photos: { photo1: 'javascript:alert(1)' } })).toThrow()
  })
  it('无效签名坐标不能注入打印页面', () => {
    const input = fixture()
    input.signatures[0]!.strokes[0]![0]!.x = Infinity
    expect(() => renderAcceptancePrint(input)).toThrow('签名数据无效')
  })
  it('纸签显示核验记录，不伪造电子笔迹或空白已签图', () => {
    const input=fixture()
    const html=renderAcceptancePrint({...input,signatures:[{role:'customer',mode:'paper',paperId:'paper-1',signedAt:'2026-09-17T00:00:00Z',strokes:[]}]})
    expect(html).toContain('纸签已核验')
    expect(html).toContain('paper-1')
    expect(html).not.toContain('<svg')
  })
})
