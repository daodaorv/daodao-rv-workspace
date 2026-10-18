<template>
  <section class="packages">
    <h2>固定整备套餐</h2>
    <el-alert title="套餐由平台维护；中心发布整备任务时只选择套餐。已发布任务保留冻结版本。" type="info" :closable="false" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button :disabled="loading" @click="load">{{ error ? '重试' : '刷新' }}</el-button>
    <el-table :data="packages" v-loading="loading"><el-table-column prop="name" label="套餐名称" /><el-table-column prop="version" label="版本" /><el-table-column label="固定执行价"><template #default="{ row }">¥{{ (row.fixedAmountCents / 100).toFixed(2) }}</template></el-table-column><el-table-column label="服务内容"><template #default="{ row }">{{ itemNames(row) }}</template></el-table-column></el-table>
    <el-form label-position="top"><el-form-item label="套餐名称"><el-input v-model="form.name" maxlength="120" /></el-form-item><el-form-item label="固定执行价（元）"><el-input-number v-model="form.fixedAmount" :min="0" :precision="2" /></el-form-item><el-form-item label="服务内容（每行一项）"><el-input v-model="form.itemsText" type="textarea" :rows="5" /></el-form-item></el-form>
    <el-button type="primary" :loading="saving" @click="save">保存并生成新版本</el-button>
  </section>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { createServicePackage, listServicePackages, type ServicePackage } from '../../../api/service-work-orders'
const itemNames = (row: ServicePackage) => row.items.map(item => item.name).join('、')
const packages = ref<ServicePackage[]>([]), error = ref(''), loading = ref(false), saving = ref(false)
const form = ref({ name: '', fixedAmount: 0, itemsText: '' })
async function load() { loading.value = true; error.value = ''; try { packages.value = await listServicePackages('cleaning') } catch (e) { error.value = e instanceof Error ? e.message : '套餐加载失败' } finally { loading.value = false } }
async function save() {
  if (saving.value) return
  const items = form.value.itemsText.split(/\r?\n/).map((name, index) => ({ code: 'item_' + (index + 1), name: name.trim(), required: true })).filter(item => item.name)
  if (form.value.name.trim().length < 2 || !items.length) { error.value = '请填写套餐名称和至少一项服务内容'; return }
  saving.value = true; error.value = ''
  try { await createServicePackage({ serviceCode: 'cleaning', name: form.value.name.trim(), fixedAmountCents: Math.round(form.value.fixedAmount * 100), items, storeScopeMode: 'all_stores', storeIds: [], evidenceRules: {} }); form.value = { name: '', fixedAmount: 0, itemsText: '' }; await load() }
  catch (e) { error.value = e instanceof Error ? e.message : '套餐保存失败，输入已保留' }
  finally { saving.value = false }
}
onMounted(load)
</script>
<style scoped>.packages{display:grid;gap:16px}.el-form{max-width:560px}</style>
