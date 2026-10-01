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
        <label>车辆说明<el-input v-model="form.description" type="textarea" /></label>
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
        <el-button type="primary" :loading="Boolean(activeId)" @click="$emit('submitCreate')">保存</el-button>
      </div>
    </el-drawer>
</template>

<script setup lang="ts">
import type { AdminVehicleCreateForm } from '../admin-vehicles-page-logic'
type IntakeProfile = { id: string; brand: string; model: string }

defineProps<{ visible: boolean; form: AdminVehicleCreateForm; featureDraft: string; profiles: IntakeProfile[]; profilesLoading: boolean; uploading: boolean; vehicleTypes: readonly { value: string; label: string }[]; featureOptions: string[]; sourceOptions: readonly { value: string; label: string }[]; businessFormOptions: { value: string; label: string }[]; storeSelection: string[]; storeOptions: unknown[]; cascaderProps: Record<string, unknown>; activeId: string }>()
const emit = defineEmits<{ 'update:visible': [value: boolean]; 'update:feature-draft': [value: string]; searchProfiles: [value: string]; applyProfile: [value: string]; addFeature: []; uploadImages: [event: Event]; 'update:store-selection': [value: string[]]; storeChange: [value: unknown]; submitCreate: [] }>()
const emitSearchProfiles = (value: string) => emit('searchProfiles', value)
</script>
