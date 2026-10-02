<template>
    <el-drawer :model-value="visible" @update:model-value="$emit('update:visible', $event)" size="560px" title="新增车辆">
      <div class="form-grid single">
        <label>调用品牌资料（选填）
          <el-select v-model="form.brandModelProfileId" filterable remote clearable :remote-method="emitSearchProfiles" :loading="profilesLoading" placeholder="输入品牌或型号查询；也可直接填写下方资料" @change="$emit('applyProfile', $event)">
            <el-option v-for="profile in profiles" :key="profile.id" :value="profile.id" :label="`${profile.brand} ${profile.model}`" />
          </el-select>
        </label>
        <label>车辆名称<el-input v-model="form.name" /></label>
        <label>品牌<el-input v-model="form.brand" /></label>
        <label>型号<el-input v-model="form.model" /></label>
        <label>车型
          <el-select v-model="form.vehicleType">
            <el-option v-for="item in vehicleTypes" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </label>
        <label>租赁基础价（元/日）<el-input-number v-model="form.rentalBasePrice" :min="0" :precision="2" /></label>
        <label>座位数<el-input-number v-model="form.seats" :min="1" :precision="0" /></label>
        <label>卧位数<el-input-number v-model="form.beds" :min="0" :precision="0" /></label>
        <label>变速箱<el-input v-model="form.transmission" /></label>
        <label>燃料类型<el-input v-model="form.fuelType" /></label>
        <label>配置
          <el-checkbox-group v-model="form.features">
            <el-checkbox v-for="option in featureOptions" :key="option" :label="option">{{ option }}</el-checkbox>
          </el-checkbox-group>
          <el-input :model-value="featureDraft" @update:model-value="$emit('update:feature-draft', $event)" placeholder="输入自定义配置后回车添加" @keyup.enter="$emit('addFeature')" />
        </label>
        <label class="full">车辆说明
          <div class="rich-editor">
            <div class="rich-editor__toolbar">
              <small>图片可多选上传，插入后可拖动调整位置。</small>
              <el-button size="small" @mousedown.prevent @click="applyRichText('bold')">B</el-button>
              <el-button size="small" @mousedown.prevent @click="applyRichText('italic')">I</el-button>
              <el-button size="small" @mousedown.prevent @click="applyRichText('insertUnorderedList')">• 列表</el-button>
              <el-button size="small" @mousedown.prevent @click="triggerEditorUpload('image')">图片</el-button>
              <el-button size="small" @mousedown.prevent @click="triggerEditorUpload('video')">视频</el-button>
              <el-button size="small" @mousedown.prevent @click="clearDescription">清空</el-button>
            </div>
            <div
              ref="descriptionEditor"
              class="rich-editor__content"
              contenteditable="true"
              @dragstart="richImageDrag.start" @dragover="richImageDrag.over" @drop="richImageDrag.drop($event, syncDescription)" @dragend="richImageDrag.end"
              @input="syncDescription"
              @blur="syncDescription"
              @keyup="saveDescriptionSelection"
              @mouseup="saveDescriptionSelection"
              @focus="saveDescriptionSelection"
            ></div>
            <input ref="editorImageInput" class="hidden-file-input" type="file" accept="image/*" multiple @change="handleEditorUpload" />
            <input ref="editorVideoInput" class="hidden-file-input" type="file" accept="video/*" @change="handleEditorUpload" />
          </div>
        </label>
        <label>车辆图片<input type="file" accept="image/*" multiple :disabled="uploading" @change="$emit('uploadImages', $event)" /></label>
        <div v-for="(src, index) in form.images" :key="index"><img :src="src" alt="车辆图片" style="width:120px;height:90px;object-fit:cover" /><el-button @click="form.images.splice(index, 1)">移除</el-button></div>
        <label>所属门店
          <el-cascader
            :model-value="storeSelection" @update:model-value="$emit('update:store-selection', $event)"
            class="full-width"
            :options="storeOptions"
            :props="cascaderProps"
            filterable
            clearable
            placeholder="请选择城市和门店"
            @change="$emit('storeChange', $event)"
          />
        </label>
        <label>状态
          <el-select v-model="form.status">
            <el-option label="可租" value="available" />
            <el-option label="下线" value="offline" />
            <el-option label="维修" value="maintenance" />
          </el-select>
        </label>
        <label>车牌<el-input v-model="form.licensePlate" /></label>
        <label>VIN<el-input v-model="form.vin" /></label>
        <label>业务形态<el-checkbox-group v-model="form.businessForms"><el-checkbox v-for="item in businessFormOptions" :key="item.value" :value="item.value">{{ item.label }}</el-checkbox></el-checkbox-group></label>
        <label>来源
          <el-select v-model="form.sourceType">
            <el-option v-for="option in sourceOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </label>
        <label>运营证号<el-input v-model="form.operationCertificateNo" /></label>
        <label>保险状态
          <el-checkbox v-model="form.insuranceStatus" true-value="insured" false-value="uninsured">在保</el-checkbox>
          <small class="field-hint">未勾选表示不在保；在保时请填写保险到期日期。</small>
        </label>
        <label>保险到期<el-date-picker v-model="form.insuranceExpireAt" type="date" value-format="YYYY-MM-DD" :disabled="form.insuranceStatus !== 'insured'" /></label>
        <label>初始里程（公里）<el-input-number v-model="form.mileage" :min="0" :precision="0" /></label>
        <label>年检到期<el-date-picker v-model="form.inspectionExpireAt" type="date" value-format="YYYY-MM-DD" /></label>
        <label>资产归属<el-input v-model="form.assetOwner" /></label>
        <label>车联网服务商<el-input v-model="form.telematicsProvider" placeholder="如：iot_vendor" /></label>
        <label>设备编号<el-input v-model="form.telematicsDeviceId" placeholder="请输入 IMEI / SN" /></label>
        <label>车联网设备绑定状态
          <el-select v-model="form.telematicsBindingStatus">
            <el-option label="未绑定" value="unbound" />
            <el-option label="待验收" value="pending" />
            <el-option label="已绑定" value="bound" />
            <el-option label="已暂停" value="suspended" />
          </el-select>
          <small class="field-hint">指车辆 GPS/车联网设备与平台车辆档案的绑定状态，不是保险或车辆归属状态。</small>
        </label>
        <label>后台备注<el-input v-model="form.adminNotes" type="textarea" :rows="3" /></label>
        <label>入库原因<el-input v-model="form.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="$emit('update:visible', false)">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeId)" @click="handleSubmit">保存</el-button>
      </div>
    </el-drawer>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { uploadAdminVehicleAsset } from '@/api/vehicles'
import { normalizeRichTextHtml, type AdminVehicleCreateForm } from '../admin-vehicles-page-logic'
import { createRichImageDrag } from '../rich-image-drag'

type IntakeProfile = { id: string; brand: string; model: string }

const props = defineProps<{ visible: boolean; form: AdminVehicleCreateForm; featureDraft: string; profiles: IntakeProfile[]; profilesLoading: boolean; uploading: boolean; vehicleTypes: readonly { value: string; label: string }[]; featureOptions: string[]; sourceOptions: readonly { value: string; label: string }[]; businessFormOptions: { value: string; label: string }[]; storeSelection: string[]; storeOptions: unknown[]; cascaderProps: Record<string, unknown>; activeId: string }>()
const emit = defineEmits<{ 'update:visible': [value: boolean]; 'update:feature-draft': [value: string]; searchProfiles: [value: string]; applyProfile: [value: string]; addFeature: []; uploadImages: [event: Event]; 'update:store-selection': [value: string[]]; storeChange: [value: unknown]; submitCreate: [] }>()
const emitSearchProfiles = (value: string) => emit('searchProfiles', value)

const descriptionEditor = ref<HTMLElement | null>(null)
const descriptionRange = ref<Range | null>(null)
const editorImageInput = ref<HTMLInputElement | null>(null)
const editorVideoInput = ref<HTMLInputElement | null>(null)
const richImageDrag = createRichImageDrag()

function syncDescriptionEditor() {
  if (!descriptionEditor.value) {
    return
  }
  if (descriptionEditor.value.innerHTML !== props.form.description) {
    descriptionEditor.value.innerHTML = props.form.description || '<p><br></p>'
  }
}

function syncDescription() {
  if (!descriptionEditor.value) {
    return
  }
  props.form.description = normalizeRichTextHtml(descriptionEditor.value.innerHTML)
}

function saveDescriptionSelection() {
  if (!descriptionEditor.value) {
    return
  }
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }
  const range = selection.getRangeAt(0)
  if (!descriptionEditor.value.contains(range.commonAncestorContainer)) {
    return
  }
  descriptionRange.value = range.cloneRange()
}

function restoreDescriptionSelection() {
  if (!descriptionEditor.value) {
    return
  }
  descriptionEditor.value.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  if (descriptionRange.value) {
    selection.addRange(descriptionRange.value)
    return
  }
  const range = document.createRange()
  range.selectNodeContents(descriptionEditor.value)
  range.collapse(false)
  selection.addRange(range)
  descriptionRange.value = range.cloneRange()
}

function applyRichText(command: string) {
  restoreDescriptionSelection()
  document.execCommand(command, false)
  saveDescriptionSelection()
  syncDescription()
}

function clearDescription() {
  props.form.description = ''
  descriptionRange.value = null
  if (descriptionEditor.value) {
    descriptionEditor.value.innerHTML = '<p><br></p>'
  }
}

function insertHtmlAtCursor(html: string) {
  const editor = descriptionEditor.value
  if (!editor) {
    return
  }
  editor.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }
  selection.removeAllRanges()
  if (descriptionRange.value) {
    selection.addRange(descriptionRange.value)
  } else {
    const initialRange = document.createRange()
    initialRange.selectNodeContents(editor)
    initialRange.collapse(false)
    selection.addRange(initialRange)
    descriptionRange.value = initialRange.cloneRange()
  }
  if (selection.rangeCount === 0) {
    editor.insertAdjacentHTML('beforeend', html)
    syncDescription()
    return
  }
  const range = selection.getRangeAt(0)
  range.deleteContents()
  const fragment = range.createContextualFragment(html)
  const lastNode = fragment.lastChild
  range.insertNode(fragment)
  if (lastNode) {
    const nextRange = document.createRange()
    nextRange.setStartAfter(lastNode)
    nextRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(nextRange)
    descriptionRange.value = nextRange.cloneRange()
  }
  syncDescription()
}

async function handleEditorUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  const isVideo = input.accept.includes('video')
  input.value = ''
  if (files.length === 0) {
    return
  }
  try {
    for (const file of files) {
      const uploaded = await uploadAdminVehicleAsset(file)
      insertHtmlAtCursor(
        isVideo
          ? `<p><video controls src="${uploaded.url}"></video></p>`
          : `<p><img src="${uploaded.url}" alt="" /></p>`
      )
    }
    ElMessage.success(`已插入 ${files.length} 个${isVideo ? '视频' : '图片'}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '素材上传失败')
  }
}

function triggerEditorUpload(kind: 'image' | 'video') {
  saveDescriptionSelection()
  if (kind === 'image') {
    editorImageInput.value?.click()
    return
  }
  editorVideoInput.value?.click()
}

function handleSubmit() {
  syncDescription()
  emit('submitCreate')
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      void nextTick(() => syncDescriptionEditor())
    }
  }
)

watch(
  () => props.form.description,
  (newDesc) => {
    if (!descriptionEditor.value || !props.visible) {
      return
    }
    if (descriptionEditor.value.innerHTML !== newDesc) {
      descriptionEditor.value.innerHTML = newDesc || '<p><br></p>'
    }
  }
)
</script>

<style scoped>
.rich-editor {
  display: grid;
  gap: 8px;
}

.rich-editor__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.rich-editor__content {
  min-height: 180px;
  padding: 12px;
  border: 1px solid rgba(22, 33, 47, 0.16);
  border-radius: 4px;
  outline: none;
  overflow: auto;
  background: #fff;
  line-height: 1.6;
}

.rich-editor__content :deep(img),
.rich-editor__content :deep(video) {
  max-width: 100%;
  border-radius: 4px;
}

.hidden-file-input {
  display: none;
}
</style>
