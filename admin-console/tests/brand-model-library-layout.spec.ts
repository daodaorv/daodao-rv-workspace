import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const source = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/modules/vehicles/pages/BrandModelLibraryPage.vue'),
  'utf8'
)
const editorSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/shared/components/RichContentEditor.vue'),
  'utf8'
)
const vehicleEditorSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/modules/vehicles/pages/AdminVehiclesPage.vue'),
  'utf8'
)
const vehicleCreateSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/modules/vehicles/components/VehicleCreateDrawer.vue'),
  'utf8'
)

describe('brand model library full-page entry layout', () => {
  it('uses a full-page form with separated sections instead of a modal dialog', () => {
    expect(source).not.toContain('<el-dialog')
    expect(source).toContain('brand-model-editor-page')
    expect(source).toContain('基础资料')
    expect(source).toContain('车辆结构化资料')
    expect(source).toContain('车辆详情')
    expect(source).toContain('车辆主轮播图')
  })

  it('sets daily rental base price on the model instead of the vehicle', () => {
    expect(source).toContain('label="日租基础价（元/日）"')
    expect(vehicleEditorSource).not.toContain('v-model="profileForm.rentalBasePrice"')
    expect(vehicleCreateSource).not.toContain('v-model="form.rentalBasePrice"')
    expect(vehicleEditorSource).not.toContain('v-model="profileForm.brand"')
    expect(vehicleEditorSource).not.toContain('v-model="profileForm.model"')
    expect(vehicleEditorSource).not.toContain('v-model="profileForm.vehicleType"')
  })

  it('removes the duplicate standalone custom configuration input', () => {
    expect(source).not.toContain('placeholder="自定义配置"')
  })

  it('keeps fuel and transmission editing inside the structured vehicle section', () => {
    expect(source).not.toContain('label="燃料类型"')
    expect(source).not.toContain('label="变速箱"')
    expect(vehicleEditorSource).not.toContain('<label>变速箱<el-input v-model="profileForm.transmission" /></label>')
    expect(vehicleEditorSource).not.toContain('<label>燃料<el-input v-model="profileForm.fuelType" /></label>')
    expect(vehicleCreateSource).not.toContain('<label>变速箱<el-input v-model="form.transmission" /></label>')
    expect(vehicleCreateSource).not.toContain('<label>燃料类型<el-input v-model="form.fuelType" /></label>')
  })

  it('exposes公众号-style rich text controls while keeping the shared editor boundary', () => {
    for (const label of ['正文', '标题', '文字颜色', '左对齐', '居中', '右对齐', '有序列表', '引用', '分隔线', '链接', '撤销', '重做']) {
      expect(editorSource).toContain(label)
    }
    expect(editorSource).toContain('useRichTextEditor')
    expect(source).toContain('htmlToRichContentDocument')
  })

  it('binds draft detail media sessions when saving both new and existing profiles', () => {
    expect(source).toContain('mediaUploadSessionIds: getSessionIds()')
    expect(source).not.toContain('!id ? { mediaUploadSessionIds: getSessionIds() }')
    expect(source).toContain(':upload="uploadBrandDetailMedia"')
    expect(vehicleCreateSource).toContain(':upload="uploadDraftDetailMedia"')
    expect(vehicleEditorSource).toContain(':upload="uploadProfileDetailMedia"')
    expect(vehicleEditorSource).toContain(':media-enabled="false"')
  })
})
