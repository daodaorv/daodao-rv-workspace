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
        <label class="full">选装包
          <el-select v-model="form.configurations" multiple filterable allow-create default-first-option placeholder="选择或输入选装包" />
        </label>
        <label class="full">参数
          <div class="param-editor">
            <div v-for="(entry, index) in paramEntries" :key="index" class="param-row">
              <el-input v-model="entry.key" placeholder="参数名" />
              <el-input v-model="entry.value" placeholder="参数值" />
              <el-button size="small" @click="paramEntries.splice(index, 1)">删除</el-button>
            </div>
            <el-button size="small" @click="paramEntries.push({ key: '', value: '' })">添加参数</el-button>
          </div>
        </label>
        <label class="full">车辆说明
          <div class="rich-editor">
            <div class="rich-editor__toolbar">
              <small>图片可多选上传，插入后可拖动调整位置。</small>
              <el-button size="small" @mousedown.prevent @click="applyCommand('bold')">B</el-button>
              <el-button size="small" @mousedown.prevent @click="applyCommand('italic')">I</el-button>
              <el-button size="small" @mousedown.prevent @click="applyCommand('insertUnorderedList')">• 列表</el-button>
              <el-button size="small" @mousedown.prevent @click="triggerUpload('image')">图片</el-button>
              <el-button size="small" @mousedown.prevent @click="triggerUpload('video')">视频</el-button>
              <el-button size="small" @mousedown.prevent @click="clear">清空</el-button>
            </div>
            <div
              ref="editorRef"
              class="rich-editor__content"
              contenteditable="true"
              @dragstart="richImageDrag.start" @dragover="richImageDrag.over" @drop="richImageDrag.drop($event, syncField)" @dragend="richImageDrag.end"
              @input="syncField"
              @blur="syncField"
              @keyup="saveSelection"
              @mouseup="saveSelection"
              @focus="saveSelection"
            ></div>
            <input ref="imageInputRef" class="hidden-file-input" type="file" accept="image/*" multiple @change="handleUpload" />
            <input ref="videoInputRef" class="hidden-file-input" type="file" accept="video/*" @change="handleUpload" />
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
        <el-button type="primary" :loading="Boolean(activeId)" :disabled="editorUploading" @click="handleSubmit">保存</el-button>
      </div>
    </el-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { AdminVehicleCreateForm } from '../admin-vehicles-page-logic'
import { useRichTextEditor } from '../composables/use-rich-text-editor'

type IntakeProfile = { id: string; brand: string; model: string }
type ParamEntry = { key: string; value: string }

const props = defineProps<{ visible: boolean; form: AdminVehicleCreateForm; featureDraft: string; profiles: IntakeProfile[]; profilesLoading: boolean; uploading: boolean; vehicleTypes: readonly { value: string; label: string }[]; featureOptions: string[]; sourceOptions: readonly { value: string; label: string }[]; businessFormOptions: { value: string; label: string }[]; storeSelection: string[]; storeOptions: unknown[]; cascaderProps: Record<string, unknown>; activeId: string }>()
const emit = defineEmits<{ 'update:visible': [value: boolean]; 'update:feature-draft': [value: string]; searchProfiles: [value: string]; applyProfile: [value: string]; addFeature: []; uploadImages: [event: Event]; 'update:store-selection': [value: string[]]; storeChange: [value: unknown]; submitCreate: [] }>()
const emitSearchProfiles = (value: string) => emit('searchProfiles', value)

const descriptionField = computed({
  get: () => props.form.description,
  set: (value: string) => { props.form.description = value }
})

const {
  editorRef,
  imageInputRef,
  videoInputRef,
  uploading: editorUploading,
  richImageDrag,
  syncEditor,
  syncField,
  saveSelection,
  applyCommand,
  clear,
  handleUpload,
  triggerUpload
} = useRichTextEditor({ field: descriptionField, visible: computed(() => props.visible) })

const paramEntries = ref<ParamEntry[]>([])

// Sync paramEntries from form.parameters when the drawer opens or profile is applied.
watch(
  () => [props.visible, props.form.parameters] as const,
  ([visible]) => {
    if (!visible) {
      paramEntries.value = []
      return
    }
    const params = props.form.parameters ?? {}
    paramEntries.value = Object.entries(params).map(([key, value]) => ({ key, value: String(value ?? '') }))
  },
  { immediate: true, deep: true }
)

function syncParameters() {
  const params: Record<string, unknown> = {}
  for (const entry of paramEntries.value) {
    const key = entry.key.trim()
    if (!key) continue
    const num = Number(entry.value)
    params[key] = entry.value !== '' && Number.isFinite(num) ? num : entry.value
  }
  props.form.parameters = params
}

function handleSubmit() {
  if (editorUploading.value) {
    ElMessage.warning('请等待素材上传完成')
    return
  }
  syncField()
  syncParameters()
  emit('submitCreate')
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      void nextTick(() => syncEditor())
    }
  }
)

watch(
  () => props.form.description,
  (newDesc) => {
    if (!editorRef.value || !props.visible) {
      return
    }
    if (editorRef.value.innerHTML !== newDesc) {
      editorRef.value.innerHTML = newDesc || '<p><br></p>'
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

.param-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.param-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.param-row .el-input {
  flex: 1;
}

.full {
  grid-column: 1 / -1;
}
</style>
