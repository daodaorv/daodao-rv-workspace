<template>
  <div v-if="canRecord || canComplete" class="wrong-return-actions">
    <el-button v-if="canRecord" type="warning" plain @click="openRecord">登记错还门店</el-button>
    <el-button v-if="canComplete" type="warning" plain @click="openTransfer">确认调回指定门店</el-button>
    <el-dialog v-model="visible" :title="mode === 'record' ? '登记错还门店' : '确认调回指定门店'" width="min(540px, 94vw)" :close-on-click-modal="false" :close-on-press-escape="!saving && !uploading" :show-close="!saving && !uploading">
      <el-form label-position="top" @submit.prevent="submit">
        <template v-if="mode === 'record'">
          <el-form-item label="实际错还门店" required>
            <el-select v-model="actualReturnStoreId" filterable :loading="loadingStores" placeholder="选择车辆实际交接门店">
              <el-option v-for="store in stores" :key="store.id" :value="store.id" :label="[store.cityName, store.name].filter(Boolean).join(' · ')" />
            </el-select>
          </el-form-item>
          <el-form-item label="实际交接时间（北京时间）" required>
            <el-date-picker v-model="actualReturnedAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="选择实际交接时间" />
          </el-form-item>
          <el-form-item label="车辆调拨运输费（元）">
            <el-input-number v-model="transportAmount" :min="0" :max="21474836.47" :precision="2" />
          </el-form-item>
          <el-form-item label="调拨运输凭证" :required="Boolean(transportAmount)">
            <input ref="fileInput" class="evidence-input" type="file" accept="image/*" multiple @change="uploadEvidence" />
            <el-button :disabled="!returnTaskId || saving || evidence.length >= 10" :loading="uploading" @click="fileInput?.click()">上传凭证</el-button>
            <p v-if="!returnTaskId">还车任务就绪后可上传凭证。</p>
            <ul v-if="evidence.length">
              <li v-for="asset in evidence" :key="asset.id">
                {{ asset.name }} <el-button link :disabled="saving" @click="evidence = evidence.filter(item => item.id !== asset.id)">移除</el-button>
              </li>
            </ul>
          </el-form-item>
        </template>
        <el-form-item :label="mode === 'record' ? '错还说明' : '调回说明'" required>
          <el-input v-model="note" type="textarea" maxlength="300" show-word-limit />
        </el-form-item>
        <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" />
        <div class="dialog-actions">
          <el-button :disabled="saving || uploading" @click="visible = false">取消</el-button>
          <el-button type="primary" native-type="submit" :loading="saving" :disabled="uploading || loadingStores || saving">确认</el-button>
        </div>
      </el-form>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElAlert, ElButton, ElDatePicker, ElDialog, ElForm, ElFormItem, ElInput, ElInputNumber, ElMessage, ElOption, ElSelect } from 'element-plus'
import { uploadFulfillmentTaskEvidence } from '@/api/fulfillment'
import { completeWrongSpecialOfferTransfer, recordWrongSpecialOfferReturn } from '@/api/order'
import { fetchStores } from '@/api/store'
import type { OrderRecord } from '@/api/types/orders'
import type { StoreItem } from '@/api/types/stores'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ order: OrderRecord; returnTaskId?: string }>()
const emit = defineEmits<{ saved: [] }>()
const auth = useAuthStore()
const status = computed(() => typeof props.order.status === 'string' ? props.order.status : props.order.status.code)
const mayAdjust = computed(() => auth.hasPermission('orders.amount.adjust'))
const canRecord = computed(() => mayAdjust.value && Boolean(props.order.specialOfferId || props.order.isSpecialOffer) && ['in_use', 'suspended'].includes(status.value) && !props.order.specialOfferWrongReturn && !props.order.specialOfferReturnSettlement)
const canComplete = computed(() => mayAdjust.value && status.value === 'suspended' && Boolean(props.order.specialOfferWrongReturn) && !props.order.specialOfferWrongReturn?.transferCompletedAt)
const mode = ref<'record' | 'transfer'>('record')
const visible = ref(false)
const saving = ref(false)
const uploading = ref(false)
const loadingStores = ref(false)
const errorMessage = ref('')
const stores = ref<StoreItem[]>([])
const actualReturnStoreId = ref('')
const actualReturnedAt = ref('')
const transportAmount = ref(0)
const evidence = ref<{ id: string; name: string }[]>([])
const fileInput = ref<HTMLInputElement | null>(null)
const note = ref('')

async function openRecord() {
  mode.value = 'record'
  actualReturnStoreId.value = ''
  actualReturnedAt.value = ''
  transportAmount.value = 0
  evidence.value = []
  note.value = ''
  errorMessage.value = ''
  visible.value = true
  loadingStores.value = true
  try {
    stores.value = (await fetchStores()).filter(store => store.id !== props.order.returnStoreId)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店加载失败'
  } finally {
    loadingStores.value = false
  }
}

function openTransfer() {
  mode.value = 'transfer'
  note.value = ''
  errorMessage.value = ''
  visible.value = true
}

async function uploadEvidence(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!props.returnTaskId || !files.length || uploading.value || saving.value) return
  if (evidence.value.length + files.length > 10) {
    errorMessage.value = '最多上传 10 张凭证'
    return
  }
  errorMessage.value = ''
  uploading.value = true
  try {
    for (const file of files) {
      const asset = await uploadFulfillmentTaskEvidence(props.returnTaskId, file)
      evidence.value.push({ id: asset.id, name: file.name })
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '凭证上传失败'
  } finally {
    uploading.value = false
  }
}

async function submit() {
  if (saving.value || uploading.value || loadingStores.value || !props.order.id) return
  const remark = note.value.trim()
  if (!remark) {
    errorMessage.value = '请填写处理说明'
    return
  }
  const transportCents = Math.round((transportAmount.value ?? 0) * 100)
  if (mode.value === 'record' && (!actualReturnStoreId.value || !actualReturnedAt.value || (transportCents > 0 && !evidence.value.length))) {
    errorMessage.value = '请填写实际门店和交接时间，有运输费用时请上传凭证'
    return
  }
  errorMessage.value = ''
  saving.value = true
  try {
    if (mode.value === 'record') {
      if (!canRecord.value) return
      await recordWrongSpecialOfferReturn(props.order.id, {
        actualReturnStoreId: actualReturnStoreId.value,
        actualReturnedAt: `${actualReturnedAt.value}+08:00`,
        transportCents,
        transportEvidenceAssetIds: evidence.value.map(asset => asset.id),
        note: remark
      })
      ElMessage.success('错还门店已登记')
    } else {
      if (!canComplete.value) return
      await completeWrongSpecialOfferTransfer(props.order.id, remark)
      ElMessage.success('调回已确认，请在指定还车门店完成验收')
    }
    visible.value = false
    emit('saved')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '错还处理保存失败'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.evidence-input {
  display: none;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
