<template>
  <el-config-provider :locale="zhCn"
    ><section class="page">
      <h1>分润与供应商结算</h1>
      <el-alert
        v-if="!enabled"
        title="分润管理暂未开放，请联系平台管理员核验合作业务与分润配置。"
        type="warning"
        :closable="false"
      /><template v-else
        ><nav aria-label="分润基础资料" class="commission-links">
          <router-link v-for="item in configurationLinks" :key="item.to" :to="item.to">{{ item.label }}</router-link>
        </nav><el-alert
          title="供应商底价仅在平台财务台账可见；订单分润只使用收费项目快照中未勾选‘不参与分润’的金额。"
          :closable="false"
        /><el-tabs v-model="tab">
          <el-tab-pane label="分润方案" name="plans"
            ><el-button type="primary" @click="planVisible = true"
              >新建分润方案</el-button
            ><el-button @click="loadPlans">刷新</el-button
            ><el-table :data="plans" empty-text="暂无方案"
              ><el-table-column
                prop="planNo"
                label="方案编号"
              /><el-table-column
                prop="businessType"
                label="业务类型"
              /><el-table-column prop="version" label="版本" /><el-table-column
                prop="status"
                label="状态"
              /><el-table-column label="操作" width="100"
                ><template #default="s"
                  ><el-button
                    v-if="s.row.status === 'draft'"
                    link
                    type="primary"
                    @click="approvePlan(s.row.id)"
                    >审批</el-button
                  ></template
                ></el-table-column
              ></el-table
            ></el-tab-pane
          >
          <el-tab-pane label="收费项规则" name="feeRules"
            ><el-form inline
              ><el-form-item label="资源类型"
                ><el-select
                  v-model="feeQuery.resourceType"
                  @change="loadFeeResourceOptions"
                  ><el-option label="车辆" value="vehicle" /><el-option
                    label="营地"
                    value="campsite" /><el-option
                    label="旅游产品"
                    value="tour" /><el-option
                    label="服务"
                    value="service" /></el-select></el-form-item
              ><el-form-item label="资源编号"
                ><el-select
                  v-if="feeResourceOptions.length"
                  v-model="feeQuery.resourceId"
                  filterable
                  clearable
                  placeholder="选择真实资源"
                  ><el-option
                    v-for="item in feeResourceOptions"
                    :key="item.id"
                    :label="item.label"
                    :value="item.id" /></el-select
                ><el-input
                  v-else
                  v-model="feeQuery.resourceId"
                  placeholder="资源编号" /></el-form-item
              ><el-form-item label="收费项类型"
                ><el-input
                  v-model="newFeeType"
                  placeholder="如 cleaning_fee" /></el-form-item
              ><el-button type="primary" @click="loadFeeRules">查询</el-button
              ><el-button @click="addFeeRule">新增收费项</el-button></el-form
            ><el-table :data="feeRules" empty-text="暂无收费项规则"
              ><el-table-column
                prop="feeType"
                label="收费项类型" /><el-table-column label="不参与分润"
                ><template #default="s"
                  ><el-checkbox
                    v-model="s.row.excludeFromCommission"
                    @change="saveFeeRule(s.row)"
                    >不参与分润</el-checkbox
                  ></template
                ></el-table-column
              ><el-table-column prop="version" label="版本" /></el-table
          ></el-tab-pane>
          <el-tab-pane label="订单分润" name="allocations"
            ><el-form inline class="allocation-filters"><el-form-item label="业务线"><el-select v-model="allocationQuery.businessType" clearable placeholder="全部"><el-option label="车辆租赁" value="vehicle_rental" /><el-option label="营地" value="campsite" /><el-option label="旅游" value="tour" /><el-option label="服务" value="service" /></el-select></el-form-item><el-form-item label="身份"><el-select v-model="allocationQuery.partyRole" clearable placeholder="全部"><el-option label="合作商" value="partner" /><el-option label="供应商" value="supplier" /><el-option label="车辆来源方" value="vehicle_source" /><el-option label="分销商" value="distributor" /><el-option label="合作门店" value="store" /><el-option label="用户" value="user" /></el-select></el-form-item><el-form-item label="状态"><el-select v-model="allocationQuery.status" clearable placeholder="全部"><el-option label="待审核" value="pending_review" /><el-option label="已审核" value="approved" /><el-option label="已结算" value="settled" /><el-option label="已调整" value="adjusted" /></el-select></el-form-item><el-button type="primary" @click="loadAllocations">查询</el-button><el-button @click="resetAllocationQuery">重置</el-button></el-form
            ><el-table :data="allocations" empty-text="暂无分润"
              ><el-table-column prop="orderNo" label="订单号" /><el-table-column
                prop="partyName"
                label="分润主体"
              /><el-table-column
                prop="partyRole"
                label="身份"
              /><el-table-column
                prop="basisCents"
                label="分润基数"
              /><el-table-column prop="excludedCents" label="排除金额" /><el-table-column
                prop="amountCents"
                label="分润金额"
              /><el-table-column prop="adjustmentCents" label="退款调整" /><el-table-column prop="payableCents" label="可结算"
              /><el-table-column prop="status" label="状态" /><el-table-column
                label="操作"
                width="100"
                ><template #default="s"
                  ><el-button
                    v-if="s.row.status === 'pending_review'"
                    link
                    type="primary"
                    @click="approveAllocation(String(s.row.id))"
                    >审批</el-button
                  ></template
                ></el-table-column
              ></el-table
            ></el-tab-pane
          >
          <el-tab-pane label="供应商应付" name="suppliers"
            ><el-button @click="loadSettlements">刷新</el-button
            ><el-button type="primary" @click="createBatch"
              >将已审核应付生成结算批次</el-button
            ><el-table :data="settlements" empty-text="暂无应付"
              ><el-table-column
                prop="subjectId"
                label="供应商" /><el-table-column
                prop="sourceType"
                label="来源业务" /><el-table-column
                prop="sourceNo"
                label="来源单号" /><el-table-column
                prop="approvedCents"
                label="应付金额" /><el-table-column
                prop="status"
                label="状态" /></el-table
            ><el-divider /><el-button @click="loadBatches"
              >刷新结算批次</el-button
            ><el-table :data="batches" empty-text="暂无结算批次"
              ><el-table-column prop="batchNo" label="批次号" /><el-table-column
                prop="totalCents"
                label="批次金额"
              /><el-table-column prop="status" label="状态" /><el-table-column
                label="操作"
                min-width="260"
                ><template #default="s"
                  ><el-button
                    v-if="s.row.status === 'draft'"
                    size="small"
                    @click="reviewBatch(s.row.id)"
                    >复核</el-button
                  ><el-button
                    v-if="s.row.status === 'approved'"
                    size="small"
                    type="primary"
                    @click="payBatch(s.row.id)"
                    >登记付款</el-button
                  ></template
                ></el-table-column
              ></el-table
            ></el-tab-pane
          ></el-tabs
        >
        <el-alert
          v-if="error"
          type="error"
          :title="error"
          :closable="false"
        /><el-dialog v-model="planVisible" title="新建分润方案"
          ><el-form
            ><el-form-item label="方案编号"
              ><el-input v-model="plan.planNo" /></el-form-item
            ><el-form-item label="业务线"
              ><el-select v-model="plan.businessType"
                ><el-option label="车辆租赁" value="vehicle_rental" /><el-option
                  label="营地"
                  value="campsite" /><el-option
                  label="旅游"
                  value="tour" /><el-option
                  label="服务订单"
                  value="service" /></el-select></el-form-item
            ><el-form-item label="分润主体"
              ><div class="participant-list"
                ><div v-for="(participant, index) in participants" :key="index" class="participant-row"
                  ><el-select v-model="participant.partyId" placeholder="选择合作方" filterable
                    ><el-option v-for="item in parties" :key="item.id" :label="item.name + '（' + item.partnerNo + '）'" :value="item.id" /></el-select
                  ><el-select v-model="participant.role" class="participant-role" placeholder="身份"
                    ><el-option label="合作商" value="partner" /><el-option label="车辆来源方" value="vehicle_source" /><el-option label="分销商" value="distributor" /><el-option label="合作门店" value="store" /></el-select
                  ><el-input-number v-model="participant.basisPoints" :min="0" :max="10000" :step="100" />
                  <el-button link type="danger" :disabled="participants.length <= 1" @click="participants.splice(index, 1)">删除</el-button
                ></div
                ><el-button size="small" @click="participants.push({ partyId: '', role: 'partner', basisPoints: 0 })">添加分润主体</el-button
              ></div></el-form-item
            ><el-form-item label="平台比例（基点）"
              ><el-input-number
                v-model="platformPoints"
                :min="0"
                :max="10000" /></el-form-item
            ></el-form
          ><template #footer
            ><el-button @click="planVisible = false">取消</el-button
            ><el-button type="primary" @click="savePlan"
              >保存草稿</el-button
            ></template
          ></el-dialog
        >
      </template>
    </section></el-config-provider
  >
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useAuthStore } from "../../stores/auth";
import { commissionConfigurationLinks, isCommissionConfigurationEnabled } from "./commission-configuration";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import {
  listCommissionPlans,
  createCommissionPlan,
  approveCommissionPlan,
  listCommissionAllocations,
  approveCommissionAllocation,
  type CommissionPlan,
  listCommissionFeeRules,
  saveCommissionFeeRule,
  type CommissionFeeRule,
} from "../../api/commission";
import {
  listSupplierSettlements,
  listSettlementBatches,
  createSettlementBatch,
  reviewSettlementBatch,
  paySettlementBatch,
  type SupplierSettlement,
  type SettlementBatch,
} from "../../api/supplier-settlements";
import { listCooperationParties } from "../../api/cooperation";
import { fetchAdminVehicles } from "../../api/vehicles";
import { fetchAdminCampsites } from "../../api/campsite";
import { fetchAdminTours } from "../../api/tour";
const enabled = isCommissionConfigurationEnabled(import.meta.env);
const auth = useAuthStore();
const configurationLinks = computed(() => commissionConfigurationLinks(auth.permissionSet));
const tab = ref("plans"),
  planVisible = ref(false),
  platformPoints = ref(7000),
  newFeeType = ref("");
const allocationQuery = ref({ businessType: "", partyRole: "", status: "" });
const plan = ref({
    planNo: "",
    businessType: "vehicle_rental",
    sourceShareOutsideOperation: false,
  }),
  participants = ref<Array<{ partyId: string; role: string; basisPoints: number }>>([{ partyId: "", role: "partner", basisPoints: 3000 }]),
  parties = ref<Array<{ id: string; name: string; partnerNo: string }>>([]);
const plans = ref<CommissionPlan[]>([]),
  settlements = ref<SupplierSettlement[]>([]),
  batches = ref<SettlementBatch[]>([]),
  allocations = ref<Array<Record<string, unknown>>>([]),
  error = ref("");
const feeQuery = ref({
    resourceType: "vehicle" as "vehicle" | "campsite" | "tour" | "service",
    resourceId: "",
  }),
  feeRules = ref<CommissionFeeRule[]>([]);
const feeResourceOptions = ref<Array<{ id: string; label: string }>>([]);
const message = (e: unknown) => (e instanceof Error ? e.message : "操作失败");
const loadPlans = async () => {
  try {
    plans.value = (await listCommissionPlans()).items;
  } catch (e) {
    error.value = message(e);
  }
};
const loadSettlements = async () => {
  try {
    settlements.value = (await listSupplierSettlements()).items;
  } catch (e) {
    error.value = message(e);
  }
};
const loadBatches = async () => {
  try {
    batches.value = await listSettlementBatches();
  } catch (e) {
    error.value = message(e);
  }
};
const reviewBatch = async (id: string) => {
  try {
    await reviewSettlementBatch(id);
    await loadBatches();
  } catch (e) {
    error.value = message(e);
  }
};
const payBatch = async (id: string) => {
  const paymentReference = window.prompt("请输入付款流水号")?.trim();
  if (!paymentReference) return;
  try {
    await paySettlementBatch(id, { paymentReference });
    await loadBatches();
  } catch (e) {
    error.value = message(e);
  }
};
const createBatch = async () => {
  const ids = settlements.value
    .filter((item) => item.status === "approved" && !item.batchId)
    .map((item) => item.id);
  if (!ids.length) {
    error.value = "当前没有可生成批次的已审核应付";
    return;
  }
  try {
    await createSettlementBatch(ids);
    await Promise.all([loadSettlements(), loadBatches()]);
  } catch (e) {
    error.value = message(e);
  }
};
const loadAllocations = async () => {
  try {
    allocations.value = (await listCommissionAllocations(allocationQuery.value)).items;
  } catch (e) {
    error.value = message(e);
  }
};
const resetAllocationQuery = () => { allocationQuery.value = { businessType: "", partyRole: "", status: "" }; void loadAllocations(); };
const loadFeeResourceOptions = async () => {
  feeQuery.value.resourceId = "";
  feeResourceOptions.value = [];
  try {
    if (feeQuery.value.resourceType === "vehicle") {
      const result = await fetchAdminVehicles({ page: 1, pageSize: 100 });
      feeResourceOptions.value = result.vehicles.map((item) => ({
        id: item.id,
        label: `${item.licensePlate || item.id} · ${item.name || "车辆"}`,
      }));
    } else if (feeQuery.value.resourceType === "campsite") {
      const result = await fetchAdminCampsites({});
      feeResourceOptions.value = result.map((item) => ({
        id: item.id,
        label: item.name,
      }));
    } else if (feeQuery.value.resourceType === "tour") {
      const result = await fetchAdminTours({});
      feeResourceOptions.value = result.map((item) => ({
        id: item.id,
        label: item.title,
      }));
    }
  } catch (e) {
    error.value = message(e);
  }
};
const loadFeeRules = async () => {
  if (!feeQuery.value.resourceId.trim()) {
    error.value = "请填写资源编号";
    return;
  }
  try {
    feeRules.value = await listCommissionFeeRules(
      feeQuery.value.resourceType,
      feeQuery.value.resourceId.trim(),
    );
  } catch (e) {
    error.value = message(e);
  }
};
const saveFeeRule = async (rule: CommissionFeeRule) => {
  try {
    await saveCommissionFeeRule({
      resourceType: feeQuery.value.resourceType,
      resourceId: feeQuery.value.resourceId.trim(),
      feeType: rule.feeType,
      excludeFromCommission: rule.excludeFromCommission,
      expectedVersion: rule.version,
    });
    await loadFeeRules();
  } catch (e) {
    error.value = message(e);
  }
};
const addFeeRule = async () => {
  if (!feeQuery.value.resourceId.trim() || !newFeeType.value.trim()) {
    error.value = "请填写资源编号和收费项类型";
    return;
  }
  try {
    await saveCommissionFeeRule({
      resourceType: feeQuery.value.resourceType,
      resourceId: feeQuery.value.resourceId.trim(),
      feeType: newFeeType.value.trim(),
      excludeFromCommission: false,
    });
    newFeeType.value = "";
    await loadFeeRules();
  } catch (e) {
    error.value = message(e);
  }
};
const approvePlan = async (id: string) => {
  try {
    await approveCommissionPlan(id);
    await loadPlans();
  } catch (e) {
    error.value = message(e);
  }
};
const approveAllocation = async (id: string) => {
  try {
    await approveCommissionAllocation(id);
    await loadAllocations();
  } catch (e) {
    error.value = message(e);
  }
};
const savePlan = async () => {
  try {
    if (
      !plan.value.planNo.trim() ||
      participants.value.some((item) => !item.partyId.trim()) ||
      platformPoints.value + participants.value.reduce((sum, item) => sum + item.basisPoints, 0) !== 10000
    )
      throw new Error("请填写方案编号、分润主体，且比例合计必须为100%");
    await createCommissionPlan({
      ...plan.value,
      basisType: "fee_items",
      participants: [
        {
          partyId: "platform",
          role: "platform",
          basisPoints: platformPoints.value,
        },
        ...participants.value,
      ],
      applicableFeeTypes: [],
      excludedFeeTypes: [],
      scopes: [
        { resourceType: "product_line", resourceId: plan.value.businessType },
      ],
      settlementTrigger: "completed_after_dispute",
      settlementCycle: "monthly",
      refundAdjustmentRule: "next_period",
    });
    planVisible.value = false;
    await loadPlans();
  } catch (e) {
    error.value = message(e);
  }
};
onMounted(() => {
  if (!enabled) return;
  void loadPlans();
  void loadSettlements();
  void loadBatches();
  void loadAllocations();
  void loadFeeResourceOptions();
  void listCooperationParties()
    .then((r) => {
      parties.value = r.items;
    })
    .catch((e) => {
      error.value = message(e);
    });
});
</script>
<style scoped>
.commission-links {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 16px;
}
.page {
  padding: 24px;
}
.page h1 {
  margin-top: 0;
}
.participant-list {
  width: 100%;
}
.participant-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}
.participant-row .el-select:first-child {
  min-width: 220px;
}
.participant-role {
  width: 130px;
}
</style>
