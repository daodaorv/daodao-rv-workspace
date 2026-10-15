<template>
    <FullPagePanel :model-value="visible" @update:model-value="$emit('update:visible', $event)" title="新增车辆">
      <div class="form-grid single">
        <h3 class="full">基础资料</h3><label class="full">调用品牌资料（选填）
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
        <VehicleStructuredFields v-model="structuredDraft" :draft-key="form.brandModelProfileId" />
        <label>车长(mm)<el-input-number v-model="form.dimensions.lengthMm" :min="0" :controls="false" placeholder="毫米" /></label>
        <label>车宽(mm)<el-input-number v-model="form.dimensions.widthMm" :min="0" :controls="false" placeholder="毫米" /></label>
        <label>车高(mm)<el-input-number v-model="form.dimensions.heightMm" :min="0" :controls="false" placeholder="毫米" /></label>
        <label class="full">车辆详情
          <RichContentEditor v-model="form.description" :visible="visible" :draft-key="mediaDraftKey" :disabled="Boolean(activeId)" :upload="uploadDraftDetailMedia" @uploading="editorUploading = $event" />
        </label>
        <label>车辆主轮播图（共 5 张：全景图、左前、右前、左后、右后）<input type="file" accept="image/*" multiple :disabled="uploading || form.images.length >= 5" @change="$emit('uploadImages', $event)" /></label>
        <div v-for="(src, index) in form.images" :key="index"><img :src="src" alt="车辆图片" style="width:120px;height:90px;object-fit:cover" /><el-button @click="form.images.splice(index, 1)">移除</el-button></div>
        <h3 class="full">车辆档案与运营资料</h3><label>所属门店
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
        <label>业务形态<el-checkbox-group v-model="form.businessForms"><el-checkbox v-for="item in businessFormOptions" :key="item.value" :value="item.value">{{ item.label }}</el-checkbox></el-checkbox-group></label>
        <label>来源
          <el-select v-model="form.sourceType" @change="form.sourceOwnerId = ''">
            <el-option v-for="option in sourceOptions" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </label>
        <label v-if="form.sourceType !== 'self_operated'">来源主体
          <el-select v-model="form.sourceOwnerId" filterable clearable :placeholder="form.sourceType === 'hosting' ? '选择托管车主' : '选择代理商或合作商'">
            <el-option v-for="owner in filteredSourceOwners" :key="owner.id" :label="owner.label" :value="owner.id" />
          </el-select>
        </label>
        <label>车辆入库时间<el-date-picker v-model="form.intakeAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" /></label>
        <label>运营证号<el-input v-model="form.operationCertificateNo" /></label>
        <label>保险状态
          <el-checkbox v-model="form.insuranceStatus" true-value="insured" false-value="uninsured">在保</el-checkbox>
          <small class="field-hint">未勾选表示不在保；在保时请填写保险到期日期。</small>
        </label>
        <label>保险到期<el-date-picker v-model="form.insuranceExpireAt" type="date" value-format="YYYY-MM-DD" :disabled="form.insuranceStatus !== 'insured'" /></label>
        <label>初始里程（公里）<el-input-number v-model="form.mileage" :min="0" :precision="0" /></label>
        <label>年检到期<el-date-picker v-model="form.inspectionExpireAt" type="date" value-format="YYYY-MM-DD" /></label>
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
    </FullPagePanel>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { AdminVehicleCreateForm } from '../admin-vehicles-page-logic'
import RichContentEditor from '@/shared/components/RichContentEditor.vue'
import FullPagePanel from '@/shared/components/FullPagePanel.vue'
import VehicleStructuredFields from './VehicleStructuredFields.vue'
import { useVehicleDraftMediaUpload } from '../composables/use-rich-text-editor'

type IntakeProfile = { id: string; brand: string; model: string }

const props = defineProps<{ visible: boolean; form: AdminVehicleCreateForm; featureDraft: string; profiles: IntakeProfile[]; profilesLoading: boolean; uploading: boolean; vehicleTypes: readonly { value: string; label: string }[]; featureOptions: string[]; sourceOptions: readonly { value: string; label: string }[]; sourceOwners?: Array<{ id: string; type: 'hosting' | 'agency' | 'partner'; label: string }>; businessFormOptions: { value: string; label: string }[]; storeSelection: string[]; storeOptions: unknown[]; cascaderProps: Record<string, unknown>; activeId: string }>()
const emit = defineEmits<{ 'update:visible': [value: boolean]; 'update:feature-draft': [value: string]; searchProfiles: [value: string]; applyProfile: [value: string]; addFeature: []; uploadImages: [event: Event]; 'update:store-selection': [value: string[]]; storeChange: [value: unknown]; submitCreate: [mediaUploadSessionIds: string[]] }>()
const emitSearchProfiles = (value: string) => emit('searchProfiles', value)
const filteredSourceOwners = computed(() => (props.sourceOwners ?? []).filter(owner => props.form.sourceType === 'hosting' ? owner.type === 'hosting' : owner.type === props.form.sourceType))
const structuredDraft = computed({
  get: () => { let parameters: Record<string, any> = {}; try { const parsed = JSON.parse(props.form.parametersText || '{}'); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) parameters = parsed } catch { /* 保存时统一校验 */ } return { ...parameters, fuelType: props.form.fuelType, transmission: props.form.transmission, features: props.form.features, layouts: parameters.layouts ?? [], equipment: parameters.equipment ?? [], berths: parameters.berths ?? [] } },
  set: (value: Record<string, any>) => { const { features, fuelType, transmission, ...parameters } = value; props.form.fuelType = typeof fuelType === 'string' ? fuelType : ''; props.form.transmission = typeof transmission === 'string' ? transmission : ''; props.form.features = Array.isArray(features) ? features : []; props.form.parametersText = JSON.stringify(parameters) }
})

const editorUploading = ref(false)
const appliedProfileVersion = ref(0)
watch(() => props.form.brandModelProfileId, id => {
  // Clearing the optional association keeps the current detail and its media.
  if (id) appliedProfileVersion.value += 1
}, { flush: 'sync' })
const mediaDraftKey = computed(() => [props.form, appliedProfileVersion.value])
const { upload: uploadDraftDetailMedia, getSessionIds } = useVehicleDraftMediaUpload({ domain: 'vehicles', visible: computed(() => props.visible), draftKey: mediaDraftKey })

function handleSubmit() {
  if (editorUploading.value) {
    ElMessage.warning('请等待素材上传完成')
    return
  }
  emit('submitCreate', getSessionIds())
}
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

.full {
  grid-column: 1 / -1;
}
</style>
