<template>
  <view class="screen direction-b-screen operation-screen system-screen">
    <view v-if="canAccounts && canRoles" class="card">
      <view class="operation-actions">
        <button class="action" :class="{ 'tab-active': tab === 'accounts' }" size="mini" @tap="switchTab('accounts')">系统账号</button>
        <button class="action" :class="{ 'tab-active': tab === 'roles' }" size="mini" @tap="switchTab('roles')">角色权限</button>
      </view>
    </view>
    <view v-if="tab === 'accounts' && canAccounts" class="card">
      <input v-model.trim="keyword" placeholder="账号、姓名或手机号" />
      <picker :range="statuses" range-key="label" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>状态：{{ statuses[statusIndex].label }}</view></picker>
      <picker :range="types" range-key="label" :value="typeIndex" @change="typeIndex = Number($event.detail.value)"><view>账号类型：{{ types[typeIndex].label }}</view></picker>
      <view class="operation-actions">
        <button class="action action-primary" size="mini" :disabled="busy" @tap="load(1)">查询账号</button>
        <button class="action" size="mini" :disabled="busy" @tap="edit('invite')">新增账号</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view><button class="action" v-if="error && !editor" size="mini" @tap="refresh">重新读取</button>
    <view v-if="busy">正在处理</view>
    <view v-if="editor" class="card">
      <view class="section-title">{{ titles[editor] }} · {{ target.nickname || target.name || '新员工' }}</view>
      <template v-if="editor === 'invite'"><input v-model.trim="phone" type="number" maxlength="11" placeholder="请输入11位有效手机号" /><input v-model.trim="nickname" placeholder="姓名" />
        <picker :range="inviteOptions" range-key="name" :value="inviteRole" @change="inviteRole = Number($event.detail.value)"><view>角色：{{ inviteOptions[inviteRole]?.name || '暂无可用角色' }}</view></picker>
      </template>
      <template v-if="editor === 'invite' || editor === 'assignment'">
        <picker :range="scopes" range-key="label" :value="scopeIndex" @change="scopeIndex = Number($event.detail.value)"><view>账号归属：{{ scopes[scopeIndex].label }}</view></picker>
        <checkbox-group v-if="scopeIndex === 0" @change="storeIds = $event.detail.value">
          <label v-for="store in stores" :key="store.id" class="choice"><checkbox :value="store.id" :checked="storeIds.includes(store.id)" />{{ store.name }}</label>
        </checkbox-group>
      </template>
      <input v-if="editor === 'invite' || editor === 'password'" v-model="password" password maxlength="64" placeholder="设置 8 至 64 位密码" />
      <picker v-if="editor === 'status'" :range="states" range-key="label" :value="newStatus" @change="newStatus = Number($event.detail.value)"><view>目标状态：{{ states[newStatus].label }}</view></picker>
      <checkbox-group v-if="editor === 'assignment' || editor === 'permissions'" @change="checked = $event.detail.value">
        <label v-for="opt in choices" :key="opt.value" class="choice"><checkbox :value="opt.value" :checked="checked.includes(opt.value)" />{{ opt.label }}</label>
      </checkbox-group>
      <input v-model.trim="reason" maxlength="200" placeholder="操作原因" />
      <view class="operation-actions">
        <button class="action action-primary" :disabled="busy" size="mini" @tap="save">确认提交</button>
        <button class="action" :disabled="busy" size="mini" @tap="close">取消</button>
      </view>
    </view>
    <template v-if="tab === 'accounts' && canAccounts">
      <view v-for="item in accounts" :key="item.id" class="card">
        <view class="section-title">{{ item.nickname }} · {{ item.phone }}</view>
        <view class="account-state">
          <text class="status-pill" :class="{ 'status-neutral': item.status === 'disabled', 'status-warning': item.status === 'frozen' }">{{ statusLabel(item.status) }}</text>
          <text>{{ roleNames(item.roles) || '未配置角色' }}</text>
        </view>
        <view>{{ typeLabel(item.userType) }} · 有效会话 {{ item.sessionSummary.activeSessionCount }}</view>
        <view class="operation-actions">
          <button class="action" :disabled="busy" size="mini" @tap="inspect(item)">权限说明</button>
          <button class="action" :disabled="busy" size="mini" @tap="edit('status',item)">修改状态</button>
          <button class="action" :disabled="busy" size="mini" v-if="item.userType === 'staff'" @tap="edit('assignment',item)">分配角色</button>
          <button class="action" :disabled="busy" size="mini" @tap="edit('password',item)">重置密码</button>
        </view>
        <view v-if="explanation?.account.id === item.id" class="detail-panel"><view>数据范围：{{ explanation.dataScope.type === 'platform' ? '平台' : '门店' }}</view><view v-for="permission in explanation.permissions" :key="permission.actionCode">{{ permission.label }} · {{ roleNames(permission.sourceRoles) }}</view></view>
      </view>
      <view v-if="!busy && !error && !accounts.length">暂无账号</view><button class="action" v-if="page < pages" :disabled="busy" size="mini" @tap="load(page + 1)">更多账号</button>
    </template>
    <template v-if="tab === 'roles' && canRoles"><view v-for="role in roles" :key="role.code" class="card"><view class="section-title">{{ role.name }} · {{ role.permissions.length }} 项权限</view><view>{{ role.description }}</view><button class="action" size="mini" :disabled="busy" @tap="edit('permissions',role)">查看并配置权限</button></view></template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
const base = '/ops/v1/system/'
const states = [{ value: 'active', label: '启用' }, { value: 'disabled', label: '停用' }, { value: 'frozen', label: '冻结' }]
const scopes = [{ value: 'store', label: '门店' }, { value: 'headquarters', label: '总部' }]
const statuses = [{ value: '', label: '全部' }, ...states], types = [{ value: '', label: '全部' }, { value: 'staff', label: '员工' }, { value: 'customer', label: '客户' }]
const titles = { invite: '新增账号', password: '重置密码', status: '修改账号状态', assignment: '分配角色', permissions: '配置角色权限' }
const statusLabel = code => states.find(item => item.value === code)?.label || '状态待核对'
const typeLabel = code => types.find(item => item.value === code)?.label || '其他账号'
const roleNames = roles => roles.map(role => role.name).join('、')
const tab = ref('accounts'), canAccounts = ref(false), canRoles = ref(false), accounts = ref([]), roles = ref([]), options = ref([]), catalog = ref([]), explanation = ref(null)
const page = ref(0), pages = ref(0), keyword = ref(''), statusIndex = ref(0), typeIndex = ref(0), busy = ref(false), error = ref('')
const editor = ref(''), target = ref({}), checked = ref([]), reason = ref(''), password = ref(''), phone = ref(''), nickname = ref(''), stores = ref([]), storeIds = ref([]), scopeIndex = ref(0), inviteRole = ref(0), newStatus = ref(0)
const inviteOptions = computed(() => options.value.filter(role => role.userTypes.includes('staff')))
const choices = computed(() => editor.value === 'assignment' ? options.value.map(role => ({ value: role.code, label: role.name })) : catalog.value.map(item => ({ value: item.actionCode, label: item.label })))
let version = 0, applied = {}
function close() { editor.value = ''; password.value = ''; reason.value = ''; target.value = {} }
function switchTab(value) { tab.value = value; close(); load(1) }
async function refresh() {
  const current = ++version; close(); accounts.value = []; roles.value = []; catalog.value = []; options.value = []; explanation.value = null; canAccounts.value = false; canRoles.value = false; error.value = ''
  if (!requireSession()) return
  busy.value = true
  try {
    const [profile, workspace] = await Promise.all([request('/v1/users/profile'), request('/v1/auth/workspace')]); if (version !== current) return
    if (workspace.scope !== 'headquarters') throw new Error('当前账号无平台系统管理权限')
    canAccounts.value = profile.permissions.includes('system.accounts.manage'); canRoles.value = profile.permissions.includes('system.roles.manage')
    if (!canAccounts.value && !canRoles.value) throw new Error('当前账号无系统管理权限')
    if (canAccounts.value) { const [result, availableStores] = await Promise.all([request(base + 'account-role-options'), request('/v1/stores')]); if (version !== current) return; options.value = result.roles; stores.value = availableStores }
    if (!canAccounts.value) tab.value = 'roles'; else if (!canRoles.value) tab.value = 'accounts'
    await load(1)
  } catch (cause) { if (current === version) error.value = cause.message }
  finally { if (current === version) busy.value = false }
}
async function load(next) {
  const current = ++version; error.value = ''; busy.value = true; explanation.value = null
  if (next === 1) { accounts.value = []; roles.value = []; page.value = 0; pages.value = 0; applied = { keyword: keyword.value || undefined, userType: types[typeIndex.value].value || undefined, status: statuses[statusIndex.value].value || undefined } }
  try {
    const result = await request(base + tab.value, { data: tab.value === 'accounts' ? { ...applied, page: next, pageSize: 20 } : undefined }); if (current !== version) return
    if (tab.value === 'accounts') { accounts.value.push(...result.accounts); page.value = next; pages.value = result.pagination.pages }
    else { roles.value = result.roles; catalog.value = result.permissionCatalog }
  } catch (cause) { if (current === version) error.value = cause.message }
  finally { if (current === version) busy.value = false }
}
function edit(kind, item = {}) {
  close(); error.value = ''; editor.value = kind; target.value = item; checked.value = kind === 'permissions' ? [...item.permissions] : (item.roles || []).map(role => role.code)
  newStatus.value = Math.max(0, states.findIndex(state => state.value === item.status)); phone.value = ''; nickname.value = ''; storeIds.value = (item.stores || []).map(store => store.id); scopeIndex.value = item.staffScope === 'headquarters' ? 1 : 0; inviteRole.value = 0
}
async function inspect(item) {
  if (explanation.value?.account.id === item.id) { explanation.value = null; return }
  const current = ++version; busy.value = true; error.value = ''
  try { const result = await request(base + 'accounts/' + encodeURIComponent(item.id) + '/permissions'); if (current === version) explanation.value = result }
  catch (cause) { if (current === version) error.value = cause.message } finally { if (current === version) busy.value = false }
}
async function save() {
  if (busy.value) return
  const kind = editor.value, note = reason.value, row = target.value, current = version
  if (kind === 'invite' && !/^1[3-9]\d{9}$/.test(phone.value)) { error.value = '请输入11位有效手机号'; return }
  if (!note) { error.value = '请填写操作原因'; return }
  if (['password','invite'].includes(kind) && password.value.trim().length < 8) { error.value = '密码至少需要八位'; return }
  const data = { reason: note }; let path, method = 'PATCH'
  if (kind === 'invite' || kind === 'assignment') {
    data.staffScope = scopes[scopeIndex.value].value
    data.storeIds = data.staffScope === 'store' ? storeIds.value : []
    if (data.staffScope === 'store' && !data.storeIds.length) { error.value = '请选择授权门店'; return }
  }
  switch (kind) {
    case 'invite': path = 'account-invitations'; method = 'POST'; Object.assign(data, { phone: phone.value, nickname: nickname.value, roleCode: inviteOptions.value[inviteRole.value]?.code, password: password.value }); break
    case 'password': path = `accounts/${encodeURIComponent(row.id)}/password-reset`; method = 'POST'; data.password = password.value; break
    case 'status': path = `accounts/${encodeURIComponent(row.id)}/status`; data.status = states[newStatus.value].value; break
    case 'assignment': path = `accounts/${encodeURIComponent(row.id)}/roles`; data.roles = options.value.filter(role => checked.value.includes(role.code)).map(({ id, code, name, type }) => ({ id, code, name, type })); break
    case 'permissions': path = `roles/${encodeURIComponent(row.code)}/permissions`; data.permissions = checked.value; break
    default: return
  }
  if (['permissions','assignment'].includes(kind) && !checked.value.length) { error.value = '请至少选择一项'; return }
  busy.value = true; error.value = ''
  try {
    const result = await new Promise((resolve,reject) => uni.showModal({ title: titles[kind], content: `确认对${row.nickname || row.name || nickname.value}执行此操作？原因：${note}`, success: resolve, fail: reject }))
    if (!result.confirm || current !== version) return
    await request(base + path, { method, data }); if (current !== version) return
    close(); await refresh()
  } catch (cause) { if (current === version) error.value = cause.message }
  finally { if (current === version) busy.value = false }
}
onShow(refresh)
onHide(() => { version++; close(); explanation.value = null })
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./system-direction-b.css"></style>
