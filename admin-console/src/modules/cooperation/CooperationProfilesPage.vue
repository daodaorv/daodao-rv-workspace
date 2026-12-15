<template>
  <section class="workbench">
    <h1>合作方档案</h1>
    <p>供车、渠道、履约门店或加盟，以及经营方均在这里建档。车辆资料回车辆库维护，方案和打款登记在分润与结算办理。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-input v-model="keyword" clearable placeholder="搜索合作方" @keyup.enter="search" />
      <el-button @click="search">查询</el-button>
      <el-button type="primary" @click="openNew">新建档案</el-button>
    </div>
    <el-table v-loading="loading" :data="items">
      <el-table-column prop="partnerNo" label="档案编号" />
      <el-table-column prop="name" label="合作方名称" />
      <el-table-column prop="entityName" label="主体名称" />
      <el-table-column label="状态"><template #default="{ row }">{{ statusLabels[row.status] ?? '未知状态' }}</template></el-table-column>
      <el-table-column label="操作" min-width="200"><template #default="{ row }">
        <el-button link type="primary" @click="openExisting(row.id)">查看档案</el-button>
        <router-link v-if="cooperationServiceEnabled" :to="{ path: '/cooperation-services/orders', query: { partnerId: row.id } }">服务单</router-link>
        <router-link v-if="rentalCommissionEnabled" :to="{ path: '/finance/rental-settlements/orders', query: { partyId: row.id } }">分账</router-link>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="visible" :title="selected ? '合作方档案' : '新建合作方档案'" width="660px" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="合作方名称"><el-input v-model.trim="form.name" :disabled="!mutableProfile" /></el-form-item>
        <el-form-item label="主体名称"><el-input v-model.trim="form.entityName" :disabled="!mutableProfile" /></el-form-item>
        <el-form-item label="主体类型"><el-radio-group v-model="form.entityType" :disabled="!mutableProfile"><el-radio value="company">组织</el-radio><el-radio value="individual">个人</el-radio></el-radio-group></el-form-item>
        <el-form-item label="联系人"><el-input v-model.trim="form.contactName" :disabled="!mutableProfile" /></el-form-item>
        <el-form-item label="联系电话"><el-input v-model.trim="form.contactPhone" :disabled="!mutableProfile" /></el-form-item>
        <el-form-item label="适用门店">
          <el-radio-group v-model="form.storeScopeMode" :disabled="!mutableProfile">
            <el-radio value="all_stores">全平台</el-radio><el-radio value="selected_stores">指定门店</el-radio>
          </el-radio-group>
          <el-select v-if="form.storeScopeMode === 'selected_stores'" v-model="form.storeIds" multiple filterable :disabled="!mutableProfile" placeholder="选择门店">
            <el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="用途">
          <el-checkbox-group v-model="roles">
            <el-checkbox v-for="item in roleOptions" :key="item.value" :value="item.value">{{ item.label }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <template v-if="selected">
          <el-form-item label="状态">
            <span>{{ statusLabels[selected.status] }}</span>
            <el-button v-for="action in transitions[selected.status] ?? []" :key="action" link type="primary" @click="changeStatus(action)">{{ transitionLabels[action] }}</el-button>
          </el-form-item>
          <el-form-item v-if="selected.status === 'active'" label="绑定登录账号">
            <p>仅支持已绑定真实手机号的账号。</p>
            <el-select v-model="accountIds" multiple filterable remote clearable :remote-method="searchAccounts" placeholder="搜索昵称或手机号码" @visible-change="handleAccountDropdown">
              <el-option v-for="account in accountOptions" :key="account.id" :value="account.id" :label="(account.nickname || '未设置昵称') + ' · ' + (/^1[3-9]\d{9}$/.test(account.phone) ? account.phone : '未绑定手机号')" :disabled="!/^1[3-9]\d{9}$/.test(account.phone) || !!account.boundPartnerId && account.boundPartnerId !== selected.id" />
            </el-select>
          </el-form-item>
          <h3>结算银行账户</h3>
          <p v-for="account in selected.settlementAccounts" :key="account.id">{{ account.accountName }} · {{ account.bankName }} · {{ account.accountNumber }}</p>
          <template v-if="['active', 'pending'].includes(selected.status)">
            <el-form-item label="银行户名"><el-input v-model.trim="bank.accountName" /></el-form-item>
            <el-form-item label="开户行"><el-input v-model.trim="bank.bankName" /></el-form-item>
            <el-form-item label="银行账号"><el-input v-model.trim="bank.accountNumber" autocomplete="off" /></el-form-item>
          </template>
        </template>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="visible = false">关闭</el-button>
        <el-button :loading="saving" type="primary" @click="save">保存档案</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { fetchStores } from '@/api/store'
import { cooperationServiceEnabled, rentalCommissionEnabled } from '@/config/business-features'
import {
  changePartnerStatus, getPartnerProfile, listPartnerAccountOptions, listPartners, removePartnerRole,
  savePartner, savePartnerAccount, savePartnerAccountBindings, savePartnerRole,
  type CooperationAccountOption, type CooperationPartner, type CooperationProfile, type PartnerInput, type PartnerRole,
} from '@/api/cooperation'

const statusLabels: Record<string, string> = { draft: '草稿', pending: '待审核', active: '已生效', rejected: '已驳回', paused: '已暂停', terminated: '已终止' }
const transitions: Record<string, string[]> = { draft: ['pending'], rejected: ['pending'], pending: ['active', 'rejected'], active: ['paused'], paused: ['active'] }
const transitionLabels: Record<string, string> = { pending: '提交审核', active: '启用', rejected: '驳回', paused: '暂停' }
const roleOptions: Array<{ value: PartnerRole; label: string }> = [
  { value: 'vehicle_source', label: '供车' }, { value: 'distributor', label: '渠道' },
  { value: 'store', label: '门店或加盟' }, { value: 'operator', label: '经营方' },
]
const makeForm = (): PartnerInput => ({ name: '', entityType: 'company', entityName: '', contactName: '', contactPhone: '', storeScopeMode: 'all_stores', storeIds: [], remark: '' })
const makeBank = () => ({ accountName: '', bankName: '', accountNumber: '' })
const items = ref<CooperationPartner[]>([])
const stores = ref<Awaited<ReturnType<typeof fetchStores>>>([])
const selected = ref<CooperationProfile>()
const keyword = ref('')
const loading = ref(false)
const saving = ref(false)
const page = ref(1)
const total = ref(0)
const error = ref('')
const formError = ref('')
const visible = ref(false)
const form = ref(makeForm())
const bank = ref(makeBank())
const accountIds = ref<string[]>([])
const accountOptions = ref<CooperationAccountOption[]>([])
const roles = ref<PartnerRole[]>([])
const mutableProfile = computed(() => !selected.value || ['draft', 'rejected'].includes(selected.value.status))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const result = await listPartners(keyword.value, page.value)
    items.value = result.items
    total.value = result.total
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '档案加载失败'
  } finally {
    loading.value = false
  }
}

function search() { page.value = 1; void load() }
function openNew() {
  selected.value = undefined
  form.value = makeForm()
  bank.value = makeBank()
  roles.value = []
  accountIds.value = []
  accountOptions.value = []
  formError.value = ''
  visible.value = true
}

function display(profile: CooperationProfile) {
  selected.value = profile
  const { name, entityType, entityName, contactName, contactPhone, storeScopeMode, storeIds, remark } = profile
  form.value = { name, entityType, entityName, contactName, contactPhone, storeScopeMode, storeIds, remark }
  roles.value = profile.roles.map(item => item.role)
  const bindings = profile.accountBindings?.filter(item => item.status === 'active') ?? []
  accountIds.value = bindings.map(item => item.accountId)
  accountOptions.value = bindings.map(item => ({ ...item.account, boundPartnerId: profile.id }))
}

async function openExisting(id: string) {
  loading.value = true
  try {
    display(await getPartnerProfile(id))
    formError.value = ''
    bank.value = makeBank()
    visible.value = true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '档案加载失败'
  } finally {
    loading.value = false
  }
}

function handleAccountDropdown(open: boolean) { if (open) void searchAccounts('') }

async function searchAccounts(text: string) {
  if (!selected.value) return
  try {
    const result = await listPartnerAccountOptions(selected.value.id, { keyword: text })
    const kept = accountOptions.value.filter(item => accountIds.value.includes(item.id))
    accountOptions.value = [...new Map([...kept, ...result.items].map(item => [item.id, item])).values()]
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '账号搜索失败'
  }
}

async function changeStatus(status: string) {
  if (!selected.value) return
  const { id, version } = selected.value
  saving.value = true
  formError.value = ''
  try {
    await changePartnerStatus(id, version, status, '运营确认合作方档案状态')
    display(await getPartnerProfile(id))
    await load()
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '状态保存失败'
  } finally {
    saving.value = false
  }
}

async function save() {
  saving.value = true
  formError.value = ''
  try {
    const chosenRoles = [...roles.value]
    const profile = selected.value
    const record = mutableProfile.value
      ? await savePartner({ ...form.value, storeIds: form.value.storeScopeMode === 'selected_stores' ? form.value.storeIds : [] }, profile?.id, profile?.version, crypto.randomUUID())
      : profile
    if (!record) return
    const saved = await getPartnerProfile(record.id)
    selected.value = saved
    const currentRoles = saved.roles.map(item => item.role)
    await Promise.all([
      ...chosenRoles.filter(role => !currentRoles.includes(role)).map(role => savePartnerRole(record.id, role)),
      ...currentRoles.filter(role => !chosenRoles.includes(role)).map(role => removePartnerRole(record.id, role)),
    ])
    const boundIds = new Set(saved.accountBindings?.map(item => item.accountId))
    const newIds = accountIds.value.filter(id => !boundIds.has(id))
    if (record.status === 'active' && newIds.length) await savePartnerAccountBindings(record.id, newIds)
    if (Object.values(bank.value).some(Boolean)) {
      await savePartnerAccount(record.id, { ...bank.value, accountType: 'bank', isDefault: true })
      bank.value = makeBank()
    }
    display(await getPartnerProfile(record.id))
    ElMessage.success('档案已保存')
    await load()
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '档案保存失败'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void load()
  void fetchStores().then(result => { stores.value = result }).catch(() => { error.value = '门店选项加载失败' })
})
</script>

<style scoped>
.workbench { padding: 24px; color: #2d2d2d; background: #fff8f0; }
.toolbar { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
.toolbar .el-input { width: 260px; }
a { color: #055e6b; margin-left: 12px; }
</style>
