<template>
  <section class="page">
    <h1>统一服务工单</h1>
    <el-alert
      title="执行人员应付仅在管理端验收通过后生成；不合格工单必须退回整改。"
      type="info"
      :closable="false"
    />
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="toolbar">
      <el-select
        v-model="status"
        clearable
        placeholder="全部状态"
        @change="changeStatus"
        ><el-option label="待验收" value="pending_acceptance" /><el-option
          label="已完成"
          value="completed" /><el-option
          label="整改中"
          value="returned_for_rework" /></el-select
      ><el-button @click="load">刷新</el-button
      ><el-button type="primary" @click="createVisible = true"
        >发布服务工单</el-button
      ><el-button @click="packageVisible = true">维护整备套餐</el-button
      >
    </div>
    <el-table :data="items" v-loading="loading" empty-text="暂无服务工单">
      <el-table-column prop="workOrderNo" label="工单号" min-width="190" />
      <el-table-column label="服务项目" width="150"><template #default="{ row }">{{ serviceName(row.serviceCode || row.serviceType) }}</template></el-table-column>
      <el-table-column label="来源业务" width="170"><template #default="{ row }">{{ sourceLabels[row.sourceType || ''] || '人工发布' }}</template></el-table-column>
      <el-table-column label="来源编号" min-width="170"><template #default="{ row }">{{ row.sourceNo || '无' }}</template></el-table-column>
      <el-table-column label="状态" width="150"><template #default="{ row }">{{ statusLabels[row.status] || row.status }}</template></el-table-column>
      <el-table-column label="执行人员" min-width="180"><template #default="{ row }">{{ executorName(row.executorDirectoryId) }}</template></el-table-column>
      <el-table-column label="执行应付" width="120"
        ><template #default="{ row }"
          >¥{{ (row.executorAmountCents / 100).toFixed(2) }}</template
        ></el-table-column
      >
      <el-table-column label="平台服务费" width="120"
        ><template #default="{ row }"
          >¥{{ (row.platformFeeCents / 100).toFixed(2) }}</template
        ></el-table-column
      >
      <el-table-column label="材料费" width="110"
        ><template #default="{ row }"
          >¥{{ (row.materialAmountCents / 100).toFixed(2) }}</template
        ></el-table-column
      >
      <el-table-column label="操作" width="300" fixed="right"
        ><template #default="{ row }"
          ><el-button link type="info" @click="editFeeRule(row)"
            >收费项规则</el-button
          ><el-button
            v-if="row.status === 'pending_acceptance'"
            link
            type="primary"
            @click="approve(row)"
            >验收通过</el-button
          ><el-button
            v-if="row.status === 'pending_acceptance'"
            link
            type="warning"
            @click="returnForRework(row)"
            >退回整改</el-button
          ></template
        ></el-table-column
      >
    </el-table>
    <el-pagination
      v-model:current-page="page"
      :page-size="20"
      :total="total"
      layout="prev, pager, next, total"
      @current-change="load"
    />
    <el-dialog v-model="createVisible" title="发布服务工单" width="560px">
      <el-form label-position="top"
        ><el-form-item label="服务项目"
          ><el-select v-model="form.serviceType"
            ><el-option v-for="item in catalogItems" :key="item.serviceCode" :label="item.name" :value="item.serviceCode" /></el-select></el-form-item
        ><el-form-item v-if="form.serviceType === 'cleaning'" label="固定整备套餐"
          ><el-select v-model="form.packageId" clearable filterable placeholder="选择固定整备套餐" style="width:100%"><el-option v-for="item in packages" :key="item.id" :label="`${item.name}（¥${(item.fixedAmountCents / 100).toFixed(2)}）`" :value="item.id" /></el-select></el-form-item
        ><el-form-item label="服务门店"
          ><el-select v-model="form.storeId" clearable filterable placeholder="选择服务门店" style="width:100%"><el-option v-for="store in stores" :key="store.id" :label="store.name" :value="store.id" /></el-select></el-form-item
        ><el-form-item v-if="form.serviceType !== 'cleaning'" label="执行主体"
          ><el-select
            v-model="form.executorDirectoryId"
            clearable
            placeholder="请选择执行主体"
            ><el-option
              v-for="item in availableExecutors"
              :key="item.id"
              :label="item.name"
              :value="item.id" /></el-select></el-form-item
        ><el-form-item label="车辆库"
          ><VehicleLibrarySelect v-model="form.vehicleId" /></el-form-item
        ><el-form-item label="发布金额（元）"
          ><el-input-number
            v-model="form.publishedAmount"
            :min="0"
            :precision="2" /></el-form-item
        ><el-form-item label="执行人员应付（元）"
          ><el-input-number
            v-model="form.executorAmount"
            :min="0"
            :precision="2"
            :disabled="form.serviceType === 'cleaning' && Boolean(form.packageId)"
          /><el-checkbox v-model="form.excludeExecutorAmount"
            >不参与分润</el-checkbox
          ></el-form-item
        ><el-form-item label="平台服务费（元）"
          ><el-input-number
            v-model="form.platformFee"
            :min="0"
            :precision="2"
          /><el-checkbox v-model="form.excludePlatformFee"
            >不参与分润</el-checkbox
          ></el-form-item
        ><el-form-item label="材料费（元）"
          ><el-input-number
            v-model="form.materialAmount"
            :min="0"
            :precision="2"
          /><el-checkbox v-model="form.excludeMaterialAmount"
            >不参与分润</el-checkbox
          ></el-form-item
        ><el-alert
          title="未勾选的收费项默认参与分润；服务材料和执行成本只进入内部应付快照，不展示给客户。"
          type="info"
          :closable="false" /><el-form-item label="工作要求"
          ><el-input
            v-model="form.requirement"
            type="textarea"
            maxlength="500" /></el-form-item
      ></el-form>
      <template #footer
        ><el-button @click="createVisible = false">取消</el-button
        ><el-button type="primary" :loading="creating" @click="create"
          >发布</el-button
        ></template
      >
    </el-dialog>
    <el-dialog v-model="packageVisible" title="维护固定整备套餐" width="560px">
      <el-alert title="套餐内容和固定执行价由平台维护；发布整备任务时只选择套餐，整备不进入供应商询价。" type="info" :closable="false" />
      <el-form label-position="top" style="margin-top: 16px">
        <el-form-item label="套餐名称"><el-input v-model="packageForm.name" maxlength="120" /></el-form-item>
        <el-form-item label="固定执行价（元）"><el-input-number v-model="packageForm.fixedAmount" :min="0" :precision="2" /></el-form-item>
        <el-form-item label="服务内容（每行一项）"><el-input v-model="packageForm.itemsText" type="textarea" :rows="5" placeholder="车内清洁\n车外清洗\n消毒" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="packageVisible = false">取消</el-button><el-button type="primary" :loading="packageSaving" @click="savePackage">保存并生成新版本</el-button></template>
    </el-dialog>
    <el-dialog v-model="ruleVisible" title="服务工单收费项规则" width="460px"
      ><div v-if="selectedRuleWorkOrder">
        <p>工单：{{ selectedRuleWorkOrder.workOrderNo }}</p>
        <p>
          平台服务费：¥{{
            (selectedRuleWorkOrder.platformFeeCents / 100).toFixed(2)
          }}
        </p>
        <el-checkbox
          v-model="ruleExclude"
          :disabled="ruleSaving"
          @change="saveRule"
          >不参与分润</el-checkbox
        >
        <div class="help">
          未勾选默认参与。执行人员应付、材料费和维修供应商费用不属于此项分润。
        </div>
      </div></el-dialog
    >
  </section>
</template>
<script setup lang="ts">
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from 'vue-router'
import { ElMessageBox } from "element-plus";
import {
  listCommissionFeeRules,
  saveCommissionFeeRule,
} from "../../api/commission";
import {
  approveServiceWorkOrder,
  createServiceWorkOrder,
  createServicePackage,
  listServiceWorkOrders,
  listServicePackages,
  returnServiceWorkOrder,
  type ServiceWorkOrder,
  type ServicePackage,
} from "../../api/service-work-orders";
import {
  listServiceExecutors,
  type ServiceExecutorDirectory,
} from "../../api/service-executors";
import { listServiceCatalog, type ServiceCatalogItem } from "../../api/service-catalog";
const items = ref<ServiceWorkOrder[]>([]),
  loading = ref(false),
  status = ref(""),
  page = ref(1),
  total = ref(0),
  error = ref(""),
  createVisible = ref(false),
  creating = ref(false),
  packageVisible = ref(false),
  packageSaving = ref(false),
  ruleVisible = ref(false),
  ruleSaving = ref(false),
  selectedRuleWorkOrder = ref<ServiceWorkOrder>(),
  ruleExclude = ref(false),
  ruleVersion = ref(0);
const route = useRoute()
const executors = ref<ServiceExecutorDirectory[]>([]);
const catalogItems = ref<ServiceCatalogItem[]>([]);
const stores = ref<Array<{ id: string; name: string }>>([]);
const packages = ref<ServicePackage[]>([]);
const statusLabels: Record<string, string> = { draft: '草稿', pending_source: '待生成执行', published: '待接单', accepted: '已接单', pending_acceptance: '待验收', returned_for_rework: '整改中', completed: '已完成', cancelled: '已取消' };
const sourceLabels: Record<string, string> = { manual: '人工发布', cooperation_service_order: '合作服务预约', order_incident_report: '售后异常', fulfillment_task: '履约任务' };
const serviceName = (code: string) => catalogItems.value.find(item => item.serviceCode === code)?.name || ({ cleaning: '整备清洁', repair: '维修', maintenance: '维护', inspection: '检查', handover: '取还车服务', parking: '停车服务' }[code] || code);
const executorName = (id?: string | null) => executors.value.find(item => item.id === id)?.name || (id ? '已绑定执行主体' : '未指派');
const form = ref({
  serviceType: "cleaning",
  packageId: "",
  storeId: "",
  vehicleId: "",
  executorDirectoryId: "",
  publishedAmount: 60,
  executorAmount: 60,
  excludeExecutorAmount: true,
  platformFee: 0,
  excludePlatformFee: false,
  materialAmount: 0,
  excludeMaterialAmount: true,
  requirement: "",
});
const packageForm = ref({ name: '', fixedAmount: 0, itemsText: '' });
const selectedPackage = computed(() => packages.value.find(item => item.id === form.value.packageId));
async function savePackage() {
  const items = packageForm.value.itemsText.split(/\r?\n/).map((name, index) => ({ code: `item_${index + 1}`, name: name.trim(), required: true })).filter(item => item.name);
  if (!packageForm.value.name.trim() || !items.length) { error.value = '请填写套餐名称和至少一项服务内容'; return; }
  packageSaving.value = true;
  try {
    await createServicePackage({ serviceCode: 'cleaning', name: packageForm.value.name.trim(), fixedAmountCents: Math.round(packageForm.value.fixedAmount * 100), items, storeScopeMode: 'all_stores', storeIds: [], evidenceRules: {} });
    packages.value = await listServicePackages('cleaning');
    packageForm.value = { name: '', fixedAmount: 0, itemsText: '' };
    packageVisible.value = false;
  } catch (e) { error.value = e instanceof Error ? e.message : '整备套餐保存失败'; }
  finally { packageSaving.value = false; }
}
watch(() => form.value.packageId, () => {
  const selected = selectedPackage.value;
  if (form.value.serviceType === 'cleaning' && selected) {
    form.value.publishedAmount = selected.fixedAmountCents / 100;
    form.value.executorAmount = selected.fixedAmountCents / 100;
    form.value.platformFee = 0;
    form.value.materialAmount = 0;
  }
});
const availableExecutors = computed(() =>
  executors.value.filter(
    (item) =>
      item.status === "active" &&
      item.serviceTypes.includes(form.value.serviceType as never) &&
      (!item.storeIds.length ||
        !form.value.storeId ||
        item.storeIds.includes(form.value.storeId)),
  ),
);
async function loadExecutors() {
  try {
  executors.value = await listServiceExecutors({ status: "active" });
  } catch (e) {
    error.value = e instanceof Error ? e.message : "执行主体加载失败";
  }
}
watch(
  () => [form.value.serviceType, form.value.storeId],
  () => {
    if (
      !availableExecutors.value.some(
        (item) => item.id === form.value.executorDirectoryId,
      )
    )
      form.value.executorDirectoryId = "";
  },
);
async function load() {
  loading.value = true;
  error.value = "";
  try {
    const result = await listServiceWorkOrders(page.value, status.value);
    items.value = result.items;
    total.value = result.total;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "工单加载失败";
  } finally {
    loading.value = false;
  }
}
function changeStatus() {
  page.value = 1;
  void load();
}
async function create() {
  if (form.value.serviceType !== 'cleaning' && !form.value.executorDirectoryId) {
    error.value = "请选择执行主体";
    return;
  }
  if (
    form.value.executorAmount +
      form.value.platformFee +
      form.value.materialAmount >
    form.value.publishedAmount
  ) {
    error.value = "执行应付、平台服务费和材料费合计不能超过发布金额";
    return;
  }
  creating.value = true;
  const stamp = Date.now();
  try {
    await createServiceWorkOrder({
      serviceType: form.value.serviceType,
      ...(form.value.serviceType === 'cleaning' && form.value.packageId ? { packageId: form.value.packageId } : {}),
      storeId: form.value.storeId || undefined,
      vehicleId: form.value.vehicleId || undefined,
      executorDirectoryId: form.value.serviceType === 'cleaning' ? undefined : form.value.executorDirectoryId || undefined,
      publishedAmountCents: Math.round(form.value.publishedAmount * 100),
      executorAmountCents: Math.round(form.value.executorAmount * 100),
      platformFeeCents: Math.round(form.value.platformFee * 100),
      materialAmountCents: Math.round(form.value.materialAmount * 100),
      feeSnapshot: [
        {
          id: `executor-fee-${stamp}`,
          feeType: "executor_fee",
          name: "执行人员服务费",
          amountCents: Math.round(form.value.executorAmount * 100),
          excludeFromCommission: form.value.excludeExecutorAmount,
        },
        {
          id: `platform-service-fee-${stamp}`,
          feeType: "platform_service_fee",
          name: "平台服务费",
          amountCents: Math.round(form.value.platformFee * 100),
          excludeFromCommission: form.value.excludePlatformFee,
        },
        {
          id: `material-fee-${stamp}`,
          feeType: "material_fee",
          name: "材料费",
          amountCents: Math.round(form.value.materialAmount * 100),
          excludeFromCommission: form.value.excludeMaterialAmount,
        },
      ],
      requirementSnapshot: { copy: form.value.requirement },
    });
    createVisible.value = false;
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : "工单发布失败";
  } finally {
    creating.value = false;
  }
}
async function editFeeRule(row: ServiceWorkOrder) {
  selectedRuleWorkOrder.value = row;
  ruleVisible.value = true;
  try {
    const rules = await listCommissionFeeRules("service", row.id);
    const rule = rules.find((item) => item.feeType === "platform_service_fee");
    ruleExclude.value = rule?.excludeFromCommission ?? false;
    ruleVersion.value = rule?.version ?? 0;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "收费项规则加载失败";
  }
}
async function saveRule() {
  if (!selectedRuleWorkOrder.value) return;
  ruleSaving.value = true;
  try {
    const saved = await saveCommissionFeeRule({
      resourceType: "service",
      resourceId: selectedRuleWorkOrder.value.id,
      feeType: "platform_service_fee",
      excludeFromCommission: ruleExclude.value,
      ...(ruleVersion.value ? { expectedVersion: ruleVersion.value } : {}),
    });
    ruleVersion.value = saved.version;
    ruleVisible.value = false;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "收费项规则保存失败";
  } finally {
    ruleSaving.value = false;
  }
}
async function approve(row: ServiceWorkOrder) {
  try {
    await approveServiceWorkOrder(row.id);
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : "验收失败";
  }
}
async function returnForRework(row: ServiceWorkOrder) {
  try {
    const result = await ElMessageBox.prompt("请填写整改要求", "退回整改", {
      inputValidator: (value) => Boolean(value?.trim()) || "整改要求不能为空",
      confirmButtonText: "确认退回",
      cancelButtonText: "取消",
    });
    await returnServiceWorkOrder(row.id, result.value);
    await load();
  } catch (e) {
    if (e !== "cancel" && e !== "close")
      error.value = e instanceof Error ? e.message : "退回失败";
  }
}
onMounted(async () => {
  const catalog = await listServiceCatalog({ status: 'active' });
  catalogItems.value = catalog.filter(item => item.requiresExecutor);
  packages.value = await listServicePackages('cleaning');
  const { fetchAdminStores } = await import('../../api/store');
  const [, , storeResult] = await Promise.all([load(), loadExecutors(), fetchAdminStores({ page: 1, pageSize: 50 })]);
  stores.value = storeResult.stores;
  if (route.query.create === '1') createVisible.value = true
});
</script>
<style scoped>
.page {
  padding: 24px;
}
.toolbar {
  display: flex;
  gap: 12px;
  margin: 20px 0;
}
.page h1 {
  margin-top: 0;
}
.help {
  color: #909399;
  font-size: 12px;
  line-height: 1.6;
  margin-top: 6px;
}
</style>
