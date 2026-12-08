<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">城市门店</p>
        <h2>门店配置与运营摘要</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="门店 / 地址 / 电话" @keyup.enter="loadStores(1)" />
        <el-select v-model="selectedCityId" placeholder="城市" @change="loadStores(1)">
          <el-option label="全部城市" value="all" />
          <el-option v-for="city in cityCards" :key="city.display.rowKey" :label="city.display.name" :value="city.city.id" />
        </el-select>
        <el-button type="primary" plain @click="loadStores(1)">刷新</el-button>
        <el-button @click="createCityByPrompt">新增城市</el-button>
        <el-button type="primary" :plain="editorVisible" @click="openCreateDrawer">新增门店</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <div class="city-grid">
      <article v-for="city in cityCards" :key="city.display.rowKey" class="city-card">
        <span>{{ city.display.name }}</span>
        <strong>{{ city.display.storeCount }}</strong>
        <small>门店数</small>
        <div class="city-card__actions">
          <el-button link type="primary" :disabled="Boolean(activeCityId)" @click="renameCityByPrompt(city.city)">改名</el-button>
          <el-button link type="danger" :disabled="Boolean(activeCityId) || city.display.storeCount > 0" @click="deleteCityByConfirm(city.city)">
            删除
          </el-button>
        </div>
      </article>
    </div>

    <div class="table-surface">
      <el-table v-loading="loading" :data="storeRows" row-key="display.rowKey" border empty-text="暂无门店数据">
        <el-table-column label="门店" min-width="220">
          <template #default="{ row }">
              <strong class="store-name-link" role="button" tabindex="0" @click="openStoreDetailWithVehicles(row.store)" @keydown.enter="openStoreDetailWithVehicles(row.store)">{{ row.display.name }}</strong>
            <small class="muted">{{ row.display.address }}</small>
          </template>
        </el-table-column>
        <el-table-column label="城市" min-width="120">
          <template #default="{ row }">{{ row.display.cityName }}</template>
        </el-table-column>
        <el-table-column label="门店类型" min-width="120">
          <template #default="{ row }">{{ row.display.storeType }}</template>
        </el-table-column>
        <el-table-column label="营业信息" min-width="190">
          <template #default="{ row }">
            {{ row.display.businessHours }}
            <small class="muted">{{ row.display.phone }}</small>
          </template>
        </el-table-column>
        <el-table-column label="服务能力" min-width="240">
          <template #default="{ row }">
            <span class="ability-line">{{ row.config.capabilityText }}</span>
            <small class="muted">{{ row.display.facilitiesText }}</small>
          </template>
        </el-table-column>
        <el-table-column label="费用/异店" min-width="260">
          <template #default="{ row }">
            系统统一费用
            <small class="muted">服务费与异地还车费用统一在系统管理配置</small>
          </template>
        </el-table-column>
        <el-table-column label="运营摘要" min-width="260">
          <template #default="{ row }">
            车辆 {{ row.display.vehicleCount }} / 取车 {{ row.display.pickupOrderCount }} / 还车 {{ row.display.returnOrderCount }}
            <small class="muted">{{ row.display.storeType }} / 托管 {{ row.display.hostingApplicationCount }}</small>
          </template>
        </el-table-column>
        <el-table-column label="开业日期" min-width="120">
          <template #default="{ row }">{{ row.display.openingDate }}</template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag :type="row.display.status === 'disabled' ? 'info' : 'success'">
              {{ row.display.status === 'disabled' ? '停用' : '启用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="170" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="loadDetail(row.store)">配置</el-button>
            <el-button link type="primary" @click="openStoreDetailWithVehicles(row.store)">车辆</el-button>
            <el-button link :type="row.display.status === 'disabled' ? 'success' : 'warning'" @click="changeStoreStatus(row.store)">
              {{ row.display.status === 'disabled' ? '启用' : '停用' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-pagination
      v-if="pagination.total > pagination.pageSize"
      class="pagination"
      background
      layout="total, sizes, prev, pager, next"
      :current-page="pagination.current"
      :page-size="pagination.pageSize"
      :page-sizes="[10, 20, 50]"
      :total="pagination.total"
      @current-change="loadStores"
      @size-change="handlePageSizeChange"
    />

    <section v-if="editorVisible" class="store-editor-page">
      <header class="store-editor-page__header">
        <div><p class="eyebrow">门店资料</p><h2>{{ createVisible ? '新增门店' : '门店配置' }}</h2></div>
        <el-button @click="editorVisible = false">返回门店列表</el-button>
      </header>
      <div v-if="createVisible || selectedStoreDetail" class="drawer-body">
        <el-descriptions v-if="!createVisible && selectedStoreDetail" :column="1" border>
          <el-descriptions-item label="门店">{{ selectedStoreDetail.name }}</el-descriptions-item>
          <el-descriptions-item label="城市">{{ selectedStoreDetail.cityName }}</el-descriptions-item>
          <el-descriptions-item label="门店类型">{{ getStoreTypeLabel(selectedStoreDetail.storeType) }}</el-descriptions-item>
          <el-descriptions-item label="地址">{{ selectedStoreDetail.address }}</el-descriptions-item>
          <el-descriptions-item label="运营摘要">
            车辆 {{ selectedStoreDetail.summary.vehicleCount }} / 取车 {{ selectedStoreDetail.summary.pickupOrderCount }} /
            还车 {{ selectedStoreDetail.summary.returnOrderCount }}
          </el-descriptions-item>
        </el-descriptions>

        <el-form label-position="top" class="edit-form" :key="createVisible ? 'create' : selectedStoreDetail?.id">
          <template v-if="createVisible">
            <el-form-item label="所属城市">
              <el-select v-model="createForm.cityId">
                <el-option v-for="city in cityCards" :key="city.display.rowKey" :label="city.display.name" :value="city.city.id" />
              </el-select>
            </el-form-item>
            <el-form-item label="门店名称"><el-input v-model="createForm.name" /></el-form-item>
          </template>
          <el-form-item label="门店类型">
            <el-select v-model="editForm.storeType" @change="handleStoreTypeChange">
              <el-option v-for="option in STORE_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="editForm.storeType !== 'direct'" :label="editForm.storeType === 'agency' ? '所属代理商' : '所属合作商'" required>
            <el-select v-model="editForm.ownerPartnerId" filterable remote clearable :remote-method="searchOwnerPartners" :loading="ownerPartnerLoading" placeholder="搜索并选择对应合作方" @focus="loadOwnerPartners">
              <el-option v-for="option in ownerPartnerOptions" :key="option.id" :label="`${option.name}（${option.partnerNo}）`" :value="option.id" />
            </el-select>
            <small class="field-hint">该归属主体会在合作方资料中反向显示此门店，并用于后续分润归集。</small>
          </el-form-item>
          <el-form-item label="异地还车">
            <el-checkbox v-model="editForm.supportsCrossStoreReturn">支持作为异地还车门店</el-checkbox>
            <small class="field-hint">这里只维护门店是否进入异地还车候选范围；费用按系统级规则自动计算。</small>
          </el-form-item>
          <el-form-item label="地址">
            <el-input v-model="editForm.address">
              <template #append>
                <el-button :loading="Boolean(locatingTarget)" @click="createVisible ? geocodeCreateAddress() : geocodeSelectedStoreAddress()">定位</el-button>
              </template>
            </el-input>
            <small class="field-hint">地址变更后请重新定位并核对地图，可点击地图修正门店入口位置。</small>
          </el-form-item>
          <el-form-item label="联系电话">
            <el-input v-model="editForm.phone" />
          </el-form-item>
          <el-form-item label="营业时间">
            <StoreBusinessHoursField v-model="editForm.businessHours" />
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="纬度">
              <el-input-number v-model="editForm.latitude" :controls="false" disabled />
            </el-form-item>
            <el-form-item label="经度">
              <el-input-number v-model="editForm.longitude" :controls="false" disabled />
            </el-form-item>
          </div>
          <div class="coordinate-actions">
            <small class="muted">{{ coordinateSource }}</small>
          </div>
          <section class="store-map-preview">
            <div class="store-map-preview__header">
              <strong>地图位置核对</strong>
              <small class="muted">点击地图可微调门店坐标</small>
            </div>
            <div ref="mapContainer" class="store-map-preview__canvas">
              <span v-if="!hasCoordinates(editForm)" class="muted">填写地址并点击“定位”后显示地图</span>
            </div>
            <el-alert v-if="mapError" :title="mapError" type="warning" :closable="false" />
            <el-button v-if="mapError" @click="renderStoreMap(editForm)">重试地图</el-button>
          </section>
          <el-form-item label="开业日期（用于资历展示/运营统计）">
            <el-date-picker v-model="editForm.openingDate" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" />
          </el-form-item>
          <el-form-item label="门店说明">
            <el-input v-model="editForm.description" type="textarea" :rows="3" :placeholder="STORE_DESCRIPTION_TEMPLATE" />
          </el-form-item>
          <section class="store-media" aria-labelledby="store-media-title">
            <h3 id="store-media-title" class="section-title">门店图片</h3>
            <p v-if="createVisible" class="field-hint">请先保存门店，再上传封面、相册和位置辅助图片。</p>
            <template v-else-if="selectedStoreDetail">
              <div class="store-media__controls">
                <label for="store-image-purpose">图片用途</label>
                <select id="store-image-purpose" v-model="storeImagePurpose" :disabled="storeImageUploading">
                  <option value="cover">封面</option>
                  <option value="gallery">相册</option>
                  <option value="location">位置辅助图</option>
                </select>
                <LibraryMediaPicker :accept="['image/jpeg','image/png','image/webp']" :folder-name="selectedStoreDetail.name" folder-domain="stores" :owner-id="selectedStoreDetail.id" :disabled="storeImageUploading || Boolean(activeStoreId)" @select="assets => selectStoreImage(assets[0].id)" />
                <label for="store-image-file">从本地上传图片</label>
                <input id="store-image-file" type="file" accept="image/jpeg,image/png,image/webp" :disabled="storeImageUploading || Boolean(activeStoreId)" @change="uploadStoreImage" />
              </div>
              <p class="field-hint">支持 JPG、PNG、WebP，单张不超过 20 MB。选取后立即保存；封面会显示在第一张。</p>
              <p v-if="storeImageUploading" role="status">正在上传门店图片…</p>
              <p v-if="storeImageError" role="alert" class="store-media__error">{{ storeImageError }}</p>
              <div v-if="selectedStoreDetail.images?.length" class="store-media__gallery">
                <figure v-for="(image, index) in (selectedStoreDetail.images ?? [])" :key="image">
                  <a :href="image" target="_blank" rel="noopener noreferrer" :aria-label="`查看门店图片 ${index + 1}`">
                    <img :src="image" :alt="`${selectedStoreDetail.name}门店图片 ${index + 1}`" loading="lazy" />
                  </a>
                  <figcaption>{{ index === 0 ? '封面' : `图片 ${index + 1}` }}</figcaption>
                </figure>
              </div>
              <p v-else class="empty-hint">暂无门店图片，请从本地上传。</p>
            </template>
          </section>
          <el-form-item :label="createVisible ? '创建原因' : '变更原因'">
            <el-input v-model="editForm.reason" />
          </el-form-item>
          <el-form-item label="设施配置">
            <StoreTagsField :key="createVisible ? 'create' : selectedStoreDetail?.id" v-model="editForm.facilitiesText" :presets="STORE_FACILITIES_TEMPLATE" label="设施" />
          </el-form-item>
          <el-form-item label="服务项目">
            <StoreTagsField :key="createVisible ? 'create' : selectedStoreDetail?.id" v-model="editForm.servicesText" :presets="STORE_SERVICES_TEMPLATE" label="服务" />
          </el-form-item>

          <h3 class="section-title">运营能力</h3>
          <el-form-item label="看车接待容量"><el-input-number v-model="configForm.mallViewingCapacity" :min="1" :max="50" :precision="0"/><span class="empty-hint">每个60分钟时段可同时接待的预约数，同门店车源共享。</span></el-form-item>
          <el-form-item label="服务能力">
            <div class="capability-grid">
              <div
                v-for="capability in configForm.serviceCapabilities"
                :key="capability.code"
                class="capability-option"
                :class="{ 'capability-option--enabled': capability.enabled }"
              >
                <el-checkbox v-model="capability.enabled">
                  <span class="capability-option__title">{{ capability.name }}</span>
                </el-checkbox>
                <small class="muted">{{ capability.description || '暂无说明' }}</small>
              </div>
            </div>
          </el-form-item>
          <section class="summary-card">
            <header class="summary-card__header"><div><h3>租赁收费设置</h3><p>租赁订单按取车门店的配置自动计入门店服务费。</p></div></header>
            <el-form-item label="门店服务费"><el-input-number v-model="editForm.rentalServiceFeeYuan" :min="0" :precision="2" :step="10" placeholder="请填写金额" aria-label="门店服务费" /><span class="muted">元／单；填写 0 表示免收</span></el-form-item>
            <p class="field-hint">默认不参与所有分润和优惠。</p>
          </section>

          <section class="sub-section">
            <div class="sub-section__header">
              <h3 class="section-title">通知接收人</h3>
              <el-button type="primary" plain @click="appendNotificationReceiver">新增接收人</el-button>
            </div>
            <div v-if="configForm.notificationReceivers.length === 0" class="empty-hint">请选择门店通知接收账号，保存后同步到任务与消息提醒。</div>
            <div
              v-for="(receiver, index) in configForm.notificationReceivers"
              :key="`${receiver.accountId || receiver.phone || 'receiver'}-${index}`"
              class="repeat-card"
            >
              <div class="inline-actions">
                <strong>接收人 {{ index + 1 }}</strong>
                <el-button link type="danger" @click="removeNotificationReceiver(index)">删除</el-button>
              </div>
              <div class="form-grid">
                <el-form-item label="选择账号">
                  <el-select
                    v-model="receiver.accountId"
                    filterable
                    placeholder="从系统账号中选择"
                    @change="applyNotificationReceiverAccount(receiver, receiver.accountId)"
                  >
                    <el-option
                      v-for="option in notificationAccountOptions"
                      :key="option.id"
                      :label="`${option.nickname} / ${option.phone}`"
                      :value="option.id"
                    />
                  </el-select>
                </el-form-item>
                <el-form-item label="通知渠道">
                  <el-select v-model="receiver.channels" multiple collapse-tags placeholder="选择通知渠道">
                    <el-option v-for="channel in channelOptions" :key="channel.code" :label="channel.name" :value="channel.code" />
                  </el-select>
                </el-form-item>
                <el-form-item label="姓名">
                  <el-input v-model="receiver.name" disabled />
                </el-form-item>
                <el-form-item label="电话">
                  <el-input v-model="receiver.phone" disabled />
                </el-form-item>
                <el-form-item label="角色">
                  <el-input v-model="receiver.role" disabled />
                </el-form-item>
              </div>
            </div>
          </section>

          <section class="sub-section">
            <div class="sub-section__header">
              <h3 class="section-title">默认指派</h3>
              <el-button type="primary" plain @click="appendDefaultAssignee">新增指派</el-button>
            </div>
            <div v-if="configForm.defaultAssignees.length === 0" class="empty-hint">请选择默认执行人，取车、还车与核验任务会优先按此规则分配。</div>
            <div
              v-for="(assignee, index) in configForm.defaultAssignees"
              :key="`${assignee.assigneeId || assignee.assigneePhone || 'assignee'}-${index}`"
              class="repeat-card"
            >
              <div class="inline-actions">
                <strong>指派 {{ index + 1 }}</strong>
                <el-button link type="danger" @click="removeDefaultAssignee(index)">删除</el-button>
              </div>
              <div class="form-grid">
                <el-form-item label="任务类型">
                  <el-select v-model="assignee.taskType" placeholder="选择任务类型">
                    <el-option v-for="option in taskTypeOptions" :key="option.code" :label="option.name" :value="option.code" />
                  </el-select>
                </el-form-item>
                <el-form-item label="选择账号">
                  <el-select
                    v-model="assignee.assigneeId"
                    filterable
                    placeholder="从移动管理员中选择"
                    @change="applyDefaultAssigneeAccount(assignee, assignee.assigneeId)"
                  >
                    <el-option
                      v-for="option in assigneeOptions"
                      :key="option.id"
                      :label="`${option.nickname} / ${option.phone}`"
                      :value="option.id"
                    />
                  </el-select>
                </el-form-item>
                <el-form-item label="姓名">
                  <el-input v-model="assignee.assigneeName" disabled />
                </el-form-item>
                <el-form-item label="电话">
                  <el-input v-model="assignee.assigneePhone" disabled />
                </el-form-item>
              </div>
            </div>
          </section>

          <h3 v-if="!createVisible" class="section-title">操作审计</h3>
          <el-table v-if="!createVisible && selectedStoreDetail" :data="selectedStoreDetail.auditLogs" size="small" border empty-text="暂无审计记录">
            <el-table-column prop="action" label="动作" min-width="130" />
            <el-table-column prop="reason" label="原因" min-width="180" />
            <el-table-column prop="operatorId" label="操作人" min-width="140" />
            <el-table-column prop="createdAt" label="时间" min-width="180" />
          </el-table>

          <div class="drawer-actions">
            <el-button @click="editorVisible = false">关闭</el-button>
            <el-button v-if="createVisible" type="primary" :loading="activeStoreId === 'creating'" @click="saveCreatedStore">创建门店</el-button>
            <el-button v-if="!createVisible && selectedStoreDetail" type="primary" :loading="activeStoreId === selectedStoreDetail.id" @click="saveStoreProfile">
              保存资料与收费
            </el-button>
            <el-button v-if="!createVisible && selectedStoreDetail" type="primary" plain :loading="activeStoreId === selectedStoreDetail.id" @click="saveStoreConfiguration">
              保存运营配置
            </el-button>
          </div>
        </el-form>
      </div>
    </section>

    <el-drawer class="direction-b-drawer" v-model="storeVehiclesVisible" size="720px" title="门店车辆">
      <div class="drawer-actions">
        <el-button type="primary" @click="openStoreVehicleCreate">新增车辆</el-button>
      </div>
      <el-alert v-if="storeVehiclesError" type="error" :closable="false" :title="storeVehiclesError" />
      <el-table v-loading="storeVehiclesLoading" :data="storeVehicles" border empty-text="该门店暂无车辆">
        <el-table-column label="车辆" min-width="220"><template #default="{ row }"><strong>{{ row.name }}</strong><small class="muted">{{ row.licensePlate || '未录入车牌' }}</small></template></el-table-column>
        <el-table-column label="业务形态" min-width="150"><template #default="{ row }">{{ (row.businessForms || []).join('、') || '-' }}</template></el-table-column>
        <el-table-column label="状态" prop="status" min-width="100" />
        <el-table-column label="操作" width="100"><template #default="{ row }"><el-button link type="primary" @click="openStoreVehicleEdit(row)">编辑</el-button></template></el-table-column>
      </el-table>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="storeVehicleEditVisible" size="520px" title="编辑门店车辆">
      <el-form label-position="top">
        <el-form-item label="车辆名称"><el-input v-model="storeVehicleEditForm.name" /></el-form-item>
        <el-form-item label="品牌"><el-input :model-value="storeVehicleEditForm.brand" readonly /></el-form-item>
        <el-form-item label="型号"><el-input :model-value="storeVehicleEditForm.model" readonly /></el-form-item>
        <el-form-item label="车牌"><el-input v-model="storeVehicleEditForm.licensePlate" /></el-form-item>
        <el-form-item label="初始里程（公里）"><el-input-number v-model="storeVehicleEditForm.mileage" :min="0" :precision="0" /></el-form-item>
        <el-form-item label="状态"><el-select v-model="storeVehicleEditForm.status"><el-option label="可租" value="available" /><el-option label="下线" value="offline" /><el-option label="维修" value="maintenance" /><el-option label="清洁" value="cleaning" /><el-option label="锁定" value="locked" /></el-select></el-form-item>
        <el-form-item label="保险状态"><el-checkbox v-model="storeVehicleEditForm.insured" true-value="insured" false-value="uninsured">在保</el-checkbox></el-form-item>
        <el-form-item label="保险到期"><el-date-picker v-model="storeVehicleEditForm.insuranceExpireAt" value-format="YYYY-MM-DD" :disabled="storeVehicleEditForm.insured !== 'insured'" /></el-form-item>
        <el-form-item label="车联网设备绑定状态"><el-select v-model="storeVehicleEditForm.telematicsBindingStatus"><el-option label="未绑定" value="unbound" /><el-option label="待验收" value="pending" /><el-option label="已绑定" value="bound" /><el-option label="已暂停" value="suspended" /></el-select><small class="field-hint">指 GPS/车联网设备与平台车辆档案的绑定状态。</small></el-form-item>
      </el-form>
      <div class="drawer-actions"><el-button @click="storeVehicleEditVisible = false">取消</el-button><el-button type="primary" :loading="storeVehicleEditSaving" @click="saveStoreVehicleEdit">保存</el-button></div>
    </el-drawer>


  </div>
</template>

<script setup lang="ts">
import LibraryMediaPicker from '@/shared/components/LibraryMediaPicker.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
const router = useRouter()
import StoreBusinessHoursField from './StoreBusinessHoursField.vue'
import StoreTagsField from './StoreTagsField.vue'
import { visibleStoreProfile } from '../store-form-fields'
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag,
  ElMessageBox
} from 'element-plus'
import {
  createAdminCity,
  createAdminStore,
  deleteAdminCity,
  fetchAdminStoreConfigurationOptions,
  fetchAdminStoreDetail,
  fetchAdminStoreOwnerPartners,
  fetchAdminStores,
  fetchCities,
  geocodeAddress,
  updateAdminCity,
  updateAdminStoreConfiguration,
  updateAdminStoreProfile,
  updateAdminStoreStatus,
  uploadAdminStoreImage
} from '@/api/store'
import { fetchMapClientConfig, reportMapClientFailure, reportMapClientSuccess } from '@/api/system'
import { fetchAdminVehicles, updateAdminVehicleProfile, updateAdminVehicleStatus } from '@/api/vehicles'
import type { AdminStoreConfigurationOptionsPayload, AdminStoreOwnerPartnerOption, AdminStoreRecord, CityItem, LocationGeocodePayload } from '@/api/types/stores'
import {
  buildAdminCityDeletePlan,
  buildAdminCityUpdatePlan,
  buildAdminStoreConfigurationUpdatePlan,
  buildAdminStoreCreatePlan,
  buildAdminStoreStatusUpdatePlan,
  buildAdminStoreUpdatePlan,
  buildStoreImageUploadPlan,
  createAdminStoreConfigurationForm,
  createAdminStoreCreateForm,
  createAdminStoreConfigurationSummaryDisplay,
  createAdminStoreProfileForm,
  createAdminStoreTableRowDisplay,
  createCityCardDisplay,
  evaluateStoreListLoad,
  getStoreTypeLabel,
  normalizeAdminStoreListPayload,
  normalizeAdminStorePayload,
  normalizeSelectedCityId,
  normalizeStoreListPayload,
  STORE_TYPE_OPTIONS,
  STORE_DESCRIPTION_TEMPLATE,
  STORE_FACILITIES_TEMPLATE,
  STORE_SERVICES_TEMPLATE
} from '../store-list-page-logic'

const cities = ref<CityItem[]>([])
const stores = ref<AdminStoreRecord[]>([])
const selectedCityId = ref('all')
const keyword = ref('')
const loading = ref(false)
const errorMessage = ref('')
const activeCityId = ref('')
const activeStoreId = ref('')
const locatingTarget = ref<'create' | 'edit' | ''>('')
const detailVisible = ref(false)
const createVisible = ref(false)
const locatedCreateAddress = ref('')
const locatedEditAddress = ref('')
const mapContainer = ref<HTMLElement | null>(null)
const mapError = ref('')
const coordinateSource = ref('坐标来源：已保存位置')
let mapGeneration = 0
let renderSequence = 0
let storeMap: any = null
let storeMapMarker: any = null
let mapScriptPromise: Promise<void> | null = null
let loadedMapScriptKey = ''
let mapScriptElement: HTMLScriptElement | null = null
const storeConfigurationOptions = ref<AdminStoreConfigurationOptionsPayload | null>(null)
const selectedStoreDetail = ref<AdminStoreRecord | null>(null)
const storeImagePurpose = ref<'cover' | 'gallery' | 'location'>('gallery')
const storeImageUploading = ref(false)
const storeImageError = ref('')
const savedEditForm = ref(createAdminStoreProfileForm(null))
const createForm = ref(createAdminStoreCreateForm(null))
const configForm = ref(createAdminStoreConfigurationForm(null))
const editForm = computed({
  get: () => createVisible.value ? createForm.value : savedEditForm.value,
  set: (value) => { savedEditForm.value = value }
})
const editorVisible = computed({
  get: () => createVisible.value || detailVisible.value,
  set: (value) => { if (!value) { createVisible.value = false; detailVisible.value = false } }
})
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

const cityCards = computed(() =>
  cities.value.map((city) => ({
    city,
    display: createCityCardDisplay(city)
  }))
)
const notificationAccountOptions = computed(() => storeConfigurationOptions.value?.notificationAccounts ?? [])
const assigneeOptions = computed(() => storeConfigurationOptions.value?.assignees ?? [])
const channelOptions = computed(() => storeConfigurationOptions.value?.channelOptions ?? [])
const taskTypeOptions = computed(() => storeConfigurationOptions.value?.taskTypeOptions ?? [])
const ownerPartnerOptions = ref<AdminStoreOwnerPartnerOption[]>([])
const ownerPartnerKeyword = ref('')
const ownerPartnerLoading = ref(false)

const storeRows = computed(() =>
  stores.value.map((store) => ({
    store,
    display: createAdminStoreTableRowDisplay(store),
    config: createAdminStoreConfigurationSummaryDisplay(store)
  }))
)
const storeVehiclesVisible = ref(false)
const storeVehiclesLoading = ref(false)
const storeVehiclesError = ref('')
const storeVehicles = ref<any[]>([])
const storeVehiclesStoreId = ref('')
const storeVehicleEditVisible = ref(false)
const storeVehicleEditSaving = ref(false)
const storeVehicleEditForm = ref<any>({ id: '', name: '', brand: '', model: '', licensePlate: '', mileage: undefined, status: 'available', insured: 'uninsured', insuranceExpireAt: '', telematicsBindingStatus: 'unbound' })

async function openStoreVehicles(store: { id: string; name: string }) {
  storeVehiclesStoreId.value = store.id
  storeVehiclesVisible.value = true
  storeVehiclesLoading.value = true
  storeVehiclesError.value = ''
  try {
    const result = await fetchAdminVehicles({ storeId: store.id, page: 1, pageSize: 50 })
    storeVehicles.value = result.vehicles
  } catch (error) {
    storeVehiclesError.value = error instanceof Error ? error.message : '门店车辆加载失败'
  } finally {
    storeVehiclesLoading.value = false
  }
}

async function openStoreDetailWithVehicles(store: any) {
  await loadDetail(store)
  await openStoreVehicles(store)
}

function openStoreVehicleCreate() {
  if (!storeVehiclesStoreId.value) return
  router.push(`/vehicles?create=1&storeId=${encodeURIComponent(storeVehiclesStoreId.value)}`)
}

function openStoreVehicleEdit(vehicle: any) {
  storeVehicleEditForm.value = { id: vehicle.id, name: vehicle.name || '', brand: vehicle.brand || '', model: vehicle.model || '', licensePlate: vehicle.licensePlate || '', mileage: vehicle.mileage, status: vehicle.status || 'available', insured: vehicle.insuranceStatus === 'insured' ? 'insured' : 'uninsured', insuranceExpireAt: vehicle.insuranceExpireAt || '', telematicsBindingStatus: vehicle.telematicsBindingStatus || 'unbound' }
  storeVehicleEditVisible.value = true
}

async function saveStoreVehicleEdit() {
  const form = storeVehicleEditForm.value
  if (!form.id) return
  storeVehicleEditSaving.value = true
  try {
    await updateAdminVehicleProfile({ vehicleId: form.id, name: form.name, licensePlate: form.licensePlate, mileage: form.mileage, insuranceStatus: form.insured, insuranceExpireAt: form.insuranceExpireAt, telematicsBindingStatus: form.telematicsBindingStatus })
    await updateAdminVehicleStatus({ vehicleId: form.id, status: form.status })
    storeVehicleEditVisible.value = false
    if (storeVehiclesStoreId.value) await openStoreVehicles({ id: storeVehiclesStoreId.value, name: '' })
  } catch (error) {
    storeVehiclesError.value = error instanceof Error ? error.message : '车辆保存失败'
  } finally {
    storeVehicleEditSaving.value = false
  }
}

function createEmptyNotificationReceiver() {
  return {
    accountId: '',
    name: '',
    phone: '',
    role: '',
    channels: [] as string[]
  }
}

function createEmptyDefaultAssignee() {
  return {
    taskType: '',
    assigneeId: '',
    assigneeName: '',
    assigneePhone: ''
  }
}

function appendNotificationReceiver() {
  configForm.value.notificationReceivers.push(createEmptyNotificationReceiver())
}

function removeNotificationReceiver(index: number) {
  configForm.value.notificationReceivers.splice(index, 1)
}

function appendDefaultAssignee() {
  configForm.value.defaultAssignees.push(createEmptyDefaultAssignee())
}

function removeDefaultAssignee(index: number) {
  configForm.value.defaultAssignees.splice(index, 1)
}

function applyNotificationReceiverAccount(receiver: typeof configForm.value.notificationReceivers[number], accountId: string) {
  const selected = notificationAccountOptions.value.find((item) => item.id === accountId)
  if (!selected) {
    receiver.accountId = ''
    receiver.name = ''
    receiver.phone = ''
    receiver.role = ''
    return
  }

  receiver.accountId = selected.id
  receiver.name = selected.nickname
  receiver.phone = selected.phone
  receiver.role = selected.roleName || selected.roleCode || ''
}

function applyDefaultAssigneeAccount(assignee: typeof configForm.value.defaultAssignees[number], assigneeId: string) {
  const selected = assigneeOptions.value.find((item) => item.id === assigneeId)
  if (!selected) {
    assignee.assigneeId = ''
    assignee.assigneeName = ''
    assignee.assigneePhone = ''
    return
  }

  assignee.assigneeId = selected.id
  assignee.assigneeName = selected.nickname
  assignee.assigneePhone = selected.phone
}

async function loadCities() {
  try {
    const cityItems = await fetchCities()
    cities.value = normalizeStoreListPayload({
      cities: cityItems,
      stores: []
    }).cities
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '城市列表加载失败'
  }
}

async function loadStoreConfigurationOptions() {
  try {
    storeConfigurationOptions.value = await fetchAdminStoreConfigurationOptions()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店统一配置选项加载失败'
  }
}

async function loadStores(page = pagination.value.current) {
  if (evaluateStoreListLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchAdminStores({
      cityId: normalizeSelectedCityId(selectedCityId.value),
      keyword: keyword.value,
      page,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminStoreListPayload(payload, pagination.value)
    stores.value = normalized.stores
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店配置列表加载失败'
  } finally {
    loading.value = false
  }
}

async function handlePageSizeChange(pageSize: number) {
  pagination.value = {
    ...pagination.value,
    pageSize
  }
  await loadStores(1)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function getCityName(cityId: string) {
  return cities.value.find((city) => city.id === cityId)?.name ?? ''
}

function normalizeAddressInput(value: string) {
  return value.trim()
}

function readGeocodeCoordinates(payload: LocationGeocodePayload) {
  const result = isRecord(payload.result) ? payload.result : null
  const location = result && isRecord(result.location) ? result.location : null
  const latitude = Number(location?.lat)
  const longitude = Number(location?.lng)

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('地址定位结果缺少经纬度')
  }

  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6))
  }
}

function hasCoordinates(form: { latitude: number; longitude: number }) {
  return Number.isFinite(form.latitude) && Math.abs(form.latitude) <= 90 && Number.isFinite(form.longitude) && Math.abs(form.longitude) <= 180 && (form.latitude !== 0 || form.longitude !== 0)
}

function disposeStoreMap() {
  mapGeneration++
  renderSequence++
  storeMapMarker?.setMap(null)
  storeMap?.destroy()
  storeMapMarker = null
  storeMap = null
  mapError.value = ''
}

onBeforeUnmount(disposeStoreMap)

function loadTencentMapScript(key: string) {
  if ((window as any).TMap && loadedMapScriptKey === key) return Promise.resolve()
  if (mapScriptPromise) return mapScriptPromise
  mapScriptElement?.remove()
  ;(window as any).TMap = undefined
  mapScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    mapScriptElement = script
    script.src = `https://map.qq.com/api/gljs?v=1.exp&key=${encodeURIComponent(key)}`
    let settled = false
    const fail = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      script.remove()
      mapScriptPromise = null
      reject(new Error('腾讯地图脚本加载失败'))
    }
    const timer = setTimeout(fail, 15000)
    script.onload = () => {
      clearTimeout(timer)
      if (!(window as any).TMap) { fail(); return }
      if (settled) return
      settled = true
      loadedMapScriptKey = key
      mapScriptPromise = null
      resolve()
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return mapScriptPromise
}

function waitForMapTiles(map: any) {
  return new Promise<void>((resolve, reject) => {
    let finished = false
    const timer = setTimeout(() => {
      if (finished) return
      finished = true
      reject(new Error('腾讯地图瓦片加载超时'))
    }, 10000)
    map.on('tilesloaded', () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      resolve()
    })
  })
}

async function renderStoreMap(form: { latitude: number; longitude: number }) {
  if (!editorVisible.value || !hasCoordinates(form) || !mapContainer.value) return
  const sequence = ++renderSequence
  const generation = mapGeneration
  mapError.value = ''
  try {
    await nextTick()
    if (sequence !== renderSequence || generation !== mapGeneration || !editorVisible.value || !mapContainer.value) return
    if (!storeMap) {
      const config = await fetchMapClientConfig()
      if (!config.keys.length) throw new Error('请先在系统配置中添加可用的腾讯地图 Key')
      for (const candidate of config.keys) {
        if (sequence !== renderSequence || generation !== mapGeneration || !editorVisible.value || !mapContainer.value) return
        try {
          await loadTencentMapScript(candidate.key)
          const TMap = (window as any).TMap
          const center = new TMap.LatLng(form.latitude, form.longitude)
          const candidateMap = new TMap.Map(mapContainer.value, { center, zoom: 16 })
          try {
            await waitForMapTiles(candidateMap)
          } catch (error) {
            candidateMap.destroy()
            throw error
          }
          if (sequence !== renderSequence || generation !== mapGeneration || !editorVisible.value || !mapContainer.value) {
            candidateMap.destroy()
            return
          }
          storeMap = candidateMap
          void reportMapClientSuccess(candidate.id).catch(() => undefined)
          break
        } catch {
          await reportMapClientFailure(candidate.id, 'network').catch(() => undefined)
        }
      }
      if (!storeMap) throw new Error('地图暂不可用，门店地址仍可手动填写')
      const TMap = (window as any).TMap
      storeMap.on('click', (event: any) => {
        if (!editorVisible.value || locatingTarget.value || activeStoreId.value) return
        const location = event.latLng
        const next = { latitude: Number(location.lat.toFixed(6)), longitude: Number(location.lng.toFixed(6)) }
        if (!hasCoordinates(next) || !editForm.value.address.trim()) return
        if (createVisible.value) {
          createForm.value = { ...createForm.value, ...next }
          locatedCreateAddress.value = normalizeAddressInput(createForm.value.address)
        } else {
          savedEditForm.value = { ...savedEditForm.value, ...next }
          locatedEditAddress.value = normalizeAddressInput(savedEditForm.value.address)
        }
        coordinateSource.value = '坐标来源：人工选点'
        storeMapMarker?.setGeometries([{ id: 'store', position: new TMap.LatLng(next.latitude, next.longitude) }])
      })
    }
    const TMap = (window as any).TMap
    const center = new TMap.LatLng(form.latitude, form.longitude)
    storeMap.setCenter(center)
    storeMapMarker?.setMap(null)
    storeMapMarker = new TMap.MultiMarker({ map: storeMap, geometries: [{ id: 'store', position: center }] })
  } catch (error) {
    if (sequence === renderSequence && generation === mapGeneration) mapError.value = error instanceof Error ? error.message : '地图预览加载失败'
  }
}

async function geocodeStoreAddress(options: {
  target: 'create' | 'edit'
  address: string
  cityName?: string
  assign: (coordinates: { latitude: number; longitude: number }, address: string) => void
}) {
  if (locatingTarget.value) return false
  const generation = mapGeneration
  const targetForm = options.target === 'create' ? createForm.value : savedEditForm.value
  const address = normalizeAddressInput(options.address)
  if (!address) {
    ElMessage.warning('请先填写门店地址')
    return false
  }

  locatingTarget.value = options.target
  errorMessage.value = ''

  try {
    const payload = await geocodeAddress({
      address,
      cityName: options.cityName
    })
    const coordinates = readGeocodeCoordinates(payload)
    if (generation !== mapGeneration || targetForm !== (options.target === 'create' ? createForm.value : savedEditForm.value) || normalizeAddressInput(targetForm.address) !== address) return false
    if (!hasCoordinates(coordinates)) throw new Error('地址定位返回无效坐标，请补充详细地址后重试')
    options.assign(coordinates, address)
    coordinateSource.value = '坐标来源：地址解析'
    ElMessage.success('已根据地址填写经纬度')
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : '地址定位失败'
    errorMessage.value = message
    ElMessage.error(message)
    return false
  } finally {
    locatingTarget.value = ''
  }
}

function geocodeCreateAddress() {
  return geocodeStoreAddress({
    target: 'create',
    address: createForm.value.address,
    cityName: getCityName(createForm.value.cityId),
    assign(coordinates, address) {
      createForm.value.latitude = coordinates.latitude
      createForm.value.longitude = coordinates.longitude
      locatedCreateAddress.value = address
      void nextTick(() => renderStoreMap(createForm.value))
    }
  })
}

function geocodeSelectedStoreAddress() {
  if (!selectedStoreDetail.value) {
    return Promise.resolve(false)
  }

  return geocodeStoreAddress({
    target: 'edit',
    address: editForm.value.address,
    cityName: selectedStoreDetail.value.cityName,
    assign(coordinates, address) {
      editForm.value.latitude = coordinates.latitude
      editForm.value.longitude = coordinates.longitude
      locatedEditAddress.value = address
      void nextTick(() => renderStoreMap(editForm.value))
    }
  })
}

async function openCreateDrawer() {
  disposeStoreMap()
  coordinateSource.value = '坐标来源：待定位'
  await loadStoreConfigurationOptions()
  detailVisible.value = false
  configForm.value = createAdminStoreConfigurationForm(null)
  createForm.value = createAdminStoreCreateForm(null)
  locatedCreateAddress.value = ''
  createVisible.value = true
  ownerPartnerOptions.value = []
  await nextTick()
  void renderStoreMap(createForm.value)
}

async function loadOwnerPartners(keyword = ownerPartnerKeyword.value) {
  const storeType = editForm.value.storeType
  if (storeType !== 'agency' && storeType !== 'partner') {
    ownerPartnerOptions.value = []
    return
  }
  ownerPartnerLoading.value = true
  ownerPartnerKeyword.value = keyword
  try {
    const result = await fetchAdminStoreOwnerPartners({ storeType, keyword, page: 1, pageSize: 100 })
    ownerPartnerOptions.value = result.items
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '合作方列表加载失败'
  } finally {
    ownerPartnerLoading.value = false
  }
}

function searchOwnerPartners(keyword: string) {
  void loadOwnerPartners(keyword)
}

function handleStoreTypeChange(value: string) {
  if (value === 'direct') {
    editForm.value.ownerPartnerId = null
    ownerPartnerOptions.value = []
    return
  }
  editForm.value.ownerPartnerId = null
  void loadOwnerPartners('')
}

function getCityOperationMessage(message: string) {
  const messages: Record<string, string> = {
    'missing city id': '缺少城市 ID',
    'missing city name': '请输入城市名称',
    'city has stores': '城市仍有关联门店，不能删除'
  }

  return messages[message] ?? message
}

function getStoreOperationMessage(message: string) {
  const messages: Record<string, string> = {
    'missing city id': '请选择所属城市',
    'missing required store fields': '请完整填写门店名称、地址、电话和营业时间',
    'missing store address': '请填写门店地址',
    'missing store coordinates': '请先根据地址定位生成经纬度'
  }

  return messages[message] ?? message
}

async function createCityByPrompt() {
  if (activeCityId.value) {
    return
  }

  try {
    const nameResult = await ElMessageBox.prompt('请输入城市名称，城市 ID 将由系统自动生成', '新增城市', {
      inputPlaceholder: '例如 杭州'
    })
    activeCityId.value = 'creating'
    errorMessage.value = ''
    await createAdminCity({
      name: String(nameResult.value ?? '')
    })
    ElMessage.success('城市已保存')
    await Promise.all([loadCities(), loadStores(pagination.value.current)])
  } catch (error) {
    if (error instanceof Error) {
      errorMessage.value = error.message
    }
  } finally {
    activeCityId.value = ''
  }
}

async function renameCityByPrompt(city: CityItem) {
  let nextName = ''

  try {
    const result = await ElMessageBox.prompt('请输入新的城市名称', '编辑城市', {
      inputValue: city.name,
      inputPlaceholder: '例如 杭州主城'
    })
    nextName = String(result.value ?? '')
  } catch {
    return
  }

  const plan = buildAdminCityUpdatePlan({
    activeCityId: activeCityId.value,
    cityId: city.id,
    name: nextName
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') {
      ElMessage.warning(getCityOperationMessage(plan.message))
    }
    return
  }

  activeCityId.value = plan.cityId
  errorMessage.value = ''

  try {
    await updateAdminCity(plan.payload)
    ElMessage.success('城市已更新')
    await Promise.all([loadCities(), loadStores(pagination.value.current)])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '城市更新失败'
  } finally {
    activeCityId.value = ''
  }
}

async function deleteCityByConfirm(city: CityItem) {
  const plan = buildAdminCityDeletePlan({
    activeCityId: activeCityId.value,
    city
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') {
      ElMessage.warning(getCityOperationMessage(plan.message))
    }
    return
  }

  try {
    await ElMessageBox.confirm(`确认删除城市「${city.name || plan.cityId}」？`, '删除城市', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
  } catch {
    return
  }

  activeCityId.value = plan.cityId
  errorMessage.value = ''

  try {
    await deleteAdminCity(plan.cityId)
    if (selectedCityId.value === plan.cityId) {
      selectedCityId.value = 'all'
    }
    ElMessage.success('城市已删除')
    await Promise.all([loadCities(), loadStores(1)])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '城市删除失败'
  } finally {
    activeCityId.value = ''
  }
}

async function loadDetail(store: AdminStoreRecord) {
  storeImageError.value = ''
  storeImagePurpose.value = 'gallery'
  disposeStoreMap()
  coordinateSource.value = '坐标来源：已保存位置'
  activeStoreId.value = store.id
  errorMessage.value = ''

  try {
    await loadStoreConfigurationOptions()
    createVisible.value = false
    const detail = normalizeAdminStorePayload(await fetchAdminStoreDetail(store.id))
    selectedStoreDetail.value = detail
    editForm.value = createAdminStoreProfileForm(detail)
    configForm.value = createAdminStoreConfigurationForm(detail)
    locatedEditAddress.value = normalizeAddressInput(detail.address)
    detailVisible.value = true
    await nextTick()
    void renderStoreMap(editForm.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店配置详情加载失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function selectStoreImage(assetId: string) {
  const store = selectedStoreDetail.value
  if (!store || storeImageUploading.value) return
  storeImageUploading.value = true
  storeImageError.value = ''
  try {
    const result = await uploadAdminStoreImage(store.id, { assetId }, storeImagePurpose.value)
    if (selectedStoreDetail.value?.id === store.id) selectedStoreDetail.value = normalizeAdminStorePayload(result.store)
    await loadStores(pagination.value.current)
  } catch (reason) { storeImageError.value = reason instanceof Error ? reason.message : '门店图片保存失败' }
  finally { storeImageUploading.value = false }
}

async function uploadStoreImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const plan = buildStoreImageUploadPlan({
    storeId: createVisible.value ? '' : selectedStoreDetail.value?.id ?? '',
    uploading: storeImageUploading.value || Boolean(activeStoreId.value),
    file
  })
  if (plan.status !== 'ready' || !file) {
    if (plan.status === 'invalid') storeImageError.value = plan.message
    return
  }
  storeImageUploading.value = true
  storeImageError.value = ''
  try {
    const result = await uploadAdminStoreImage(plan.storeId, file, storeImagePurpose.value)
    if (!createVisible.value && selectedStoreDetail.value?.id === plan.storeId) {
      selectedStoreDetail.value = normalizeAdminStorePayload(result.store)
    }
    ElMessage.success('门店图片已保存')
    await loadStores(pagination.value.current)
  } catch (error) {
    if (!createVisible.value && selectedStoreDetail.value?.id === plan.storeId) {
      storeImageError.value = error instanceof Error ? error.message : '门店图片上传失败，请重试'
    }
  } finally {
    storeImageUploading.value = false
  }
}

async function saveCreatedStore() {
  if (locatingTarget.value || activeStoreId.value) return
  if (!hasCoordinates(createForm.value) || normalizeAddressInput(createForm.value.address) !== locatedCreateAddress.value) {
    const located = await geocodeCreateAddress()
    if (!located) {
      return
    }
  }

  const plan = buildAdminStoreCreatePlan({
    activeStoreId: activeStoreId.value,
    form: visibleStoreProfile(createForm.value),
    configuration: configForm.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') {
      ElMessage.warning(getStoreOperationMessage(plan.message))
    }
    return
  }

  activeStoreId.value = 'creating'
  errorMessage.value = ''

  try {
    const created = normalizeAdminStorePayload(await createAdminStore(plan.payload))
    createVisible.value = false
    selectedStoreDetail.value = created
    editForm.value = createAdminStoreProfileForm(created)
    configForm.value = createAdminStoreConfigurationForm(created)
    detailVisible.value = true
    locatedEditAddress.value = normalizeAddressInput(created.address)
    storeImageError.value = ''
    ElMessage.success('门店已创建，可以继续上传图片')
    await Promise.all([loadCities(), loadStores(1)])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店创建失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function changeStoreStatus(store: AdminStoreRecord) {
  const normalized = normalizeAdminStorePayload(store)
  const nextStatus = normalized.status === 'disabled' ? 'active' : 'disabled'
  let reason = ''

  try {
    const result = await ElMessageBox.prompt('请输入变更原因', nextStatus === 'disabled' ? '停用门店' : '启用门店')
    reason = String(result.value ?? '')
  } catch {
    return
  }

  const plan = buildAdminStoreStatusUpdatePlan({
    activeStoreId: activeStoreId.value,
    storeId: normalized.id,
    currentStatus: normalized.status,
    nextStatus,
    reason
  })

  if (plan.status !== 'ready') {
    return
  }

  activeStoreId.value = plan.storeId
  errorMessage.value = ''

  try {
    const updated = normalizeAdminStorePayload(await updateAdminStoreStatus(plan.payload))
    if (selectedStoreDetail.value?.id === updated.id) {
      selectedStoreDetail.value = updated
      editForm.value = createAdminStoreProfileForm(updated)
      configForm.value = createAdminStoreConfigurationForm(updated)
      locatedEditAddress.value = normalizeAddressInput(updated.address)
    }
    ElMessage.success('门店状态已更新')
    await Promise.all([loadCities(), loadStores(pagination.value.current)])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店状态更新失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function saveStoreProfile() {
  if (locatingTarget.value || activeStoreId.value) return
  if (!selectedStoreDetail.value) {
    return
  }

  if (!hasCoordinates(editForm.value) || normalizeAddressInput(editForm.value.address) !== locatedEditAddress.value) {
    const located = await geocodeSelectedStoreAddress()
    if (!located) {
      return
    }
  }

  const plan = buildAdminStoreUpdatePlan({
    activeStoreId: activeStoreId.value,
    storeId: selectedStoreDetail.value?.id,
    form: visibleStoreProfile(editForm.value)
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') {
      ElMessage.warning(getStoreOperationMessage(plan.message))
    }
    return
  }

  activeStoreId.value = plan.storeId
  errorMessage.value = ''

  try {
    const updated = normalizeAdminStorePayload(await updateAdminStoreProfile(plan.payload))
    selectedStoreDetail.value = updated
    editForm.value = createAdminStoreProfileForm(updated)
    locatedEditAddress.value = normalizeAddressInput(updated.address)
    ElMessage.success('门店配置已保存')
    await loadStores(pagination.value.current)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店配置保存失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function saveStoreConfiguration() {
  const plan = buildAdminStoreConfigurationUpdatePlan({
    activeStoreId: activeStoreId.value,
    storeId: selectedStoreDetail.value?.id,
    form: configForm.value
  })

  if (plan.status !== 'ready') {
    return
  }

  activeStoreId.value = plan.storeId
  errorMessage.value = ''

  try {
    const updated = normalizeAdminStorePayload(await updateAdminStoreConfiguration(plan.payload))
    selectedStoreDetail.value = updated
    configForm.value = createAdminStoreConfigurationForm(updated)
    ElMessage.success('门店运营配置已保存')
    await loadStores(pagination.value.current)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店运营配置保存失败'
  } finally {
    activeStoreId.value = ''
  }
}

onMounted(async () => {
  await Promise.all([loadCities(), loadStores(1), loadStoreConfigurationOptions()])
})
</script>

<style scoped>
.page,
.toolbar,
.drawer-body,
.edit-form {
  display: grid;
  gap: 16px;
}

.store-editor-page {
  display: grid;
  gap: 18px;
  min-height: calc(100vh - 32px);
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-bg);
}

.store-editor-page__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  position: sticky;
  top: 0;
  z-index: 2;
  padding-bottom: 14px;
  background: var(--dd-surface);
  border-bottom: 1px solid var(--dd-line);
}

.store-editor-page__header h2 { margin: 0; }

.store-media,
.store-media__controls {
  display: grid;
  gap: 8px;
}

.store-media__controls select,
.store-media__controls input {
  max-width: 100%;
}

.store-media__gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: 12px;
}

.store-media__gallery figure {
  margin: 0;
}

.store-media__gallery img {
  width: 100%;
  height: 110px;
  object-fit: cover;
  border-radius: 8px;
}

.store-media__error {
  color: var(--el-color-danger);
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: 240px 160px auto auto auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.city-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.city-card {
  display: grid;
  gap: 6px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: var(--dd-card);
}

.city-card strong {
  font-size: 28px;
}

.city-card__actions {
  display: flex;
  gap: 8px;
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.ability-line {
  display: block;
}

.pagination {
  justify-content: flex-end;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.section-title {
  margin: 8px 0 0;
  font-size: 16px;
}

.summary-card,
.sub-section {
  display: grid;
  gap: 12px;
}

.summary-card {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: var(--dd-teal-50);
}

.summary-card__header,
.sub-section__header,
.inline-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.summary-card__header h3,
.sub-section__header h3 {
  margin: 0;
}

.summary-card__header p {
  margin: 4px 0 0;
  color: var(--dd-text-secondary);
}

.capability-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.capability-option {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-card);
}

.capability-option--enabled {
  border-color: var(--dd-nav);
  background: var(--dd-teal-50);
}

.capability-option :deep(.el-checkbox) {
  align-items: flex-start;
}

.capability-option__title {
  font-weight: 600;
}

.repeat-card {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-teal-50);
}

.empty-hint {
  padding: 10px 12px;
  border: 1px dashed var(--dd-line);
  border-radius: 8px;
  color: var(--dd-text-secondary);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.field-hint,
.coordinate-actions {
  margin: 0;
  color: var(--dd-text-secondary);
}

.store-map-preview {
  display: grid;
  gap: 8px;
}

.store-map-preview__header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

.store-map-preview__canvas {
  display: grid;
  place-items: center;
  min-height: 280px;
  overflow: hidden;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-line-soft);
}

.edit-form {
  padding: 20px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.edit-form :deep(.el-select) {
  width: 100%;
}

@media (max-width: 960px) {
  .toolbar,
  .toolbar__actions,
  .form-grid,
  .capability-grid {
    grid-template-columns: 1fr;
  }
}
.page {
  min-width: 0;
}

.table-surface {
  min-width: 0;
  overflow-x: auto;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.table-surface :deep(.el-table),
.direction-b-drawer :deep(.el-table) {
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
}

.direction-b-drawer {
  --el-drawer-bg-color: var(--dd-surface);
  max-width: 100vw;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
}

.direction-b-drawer :deep(.el-drawer__title) {
  font-size: var(--dd-pc-section);
  font-weight: 600;
}
</style>
