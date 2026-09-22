<template>
  <div class="page">
    <section v-if="!isModelEditorPage" class="toolbar">
      <div>
        <p class="eyebrow">车辆中心</p>
        <h2>{{ vehicleResourcePageTitle }}</h2>
      </div>
      <div class="toolbar__actions">
        <template v-if="isVehicleLibraryView">
          <el-select v-model="libraryStoreFilter" clearable filterable placeholder="全部门店" @change="loadVehicles"><el-option v-for="item in stores" :key="item.id" :value="item.id" :label="item.name" /></el-select>
          <el-select v-model="libraryModelFilter" clearable filterable placeholder="全部车型" @change="loadVehicles"><el-option v-for="item in vehicleModels" :key="item.id" :value="item.id" :label="item.name" /></el-select>
          <el-select v-model="businessUseFilter" clearable placeholder="全部业务用途" @change="loadVehicles"><el-option v-for="item in businessUses" :key="item.value" :value="item.value" :label="item.label" /></el-select>
          <el-input v-model="keyword" clearable placeholder="车辆 / 品牌 / 型号 / 车牌 / VIN" @keyup.enter="loadVehicles" />
          <el-select v-model="statusFilter" placeholder="状态" @change="loadVehicles">
            <el-option label="全部状态" value="all" />
            <el-option label="可租" value="available" />
            <el-option label="维修" value="maintenance" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="使用中" value="in_use" /><el-option label="锁定" value="locked" /><el-option label="退役" value="retired" />
            <el-option label="下线" value="offline" />
          </el-select>
          <el-button type="primary" @click="loadVehicles">刷新</el-button>
          <el-button @click="openVehicleCreate">新增车辆</el-button>
        </template>
        <template v-else>
          <el-button @click="openModelEditor()">新增车型</el-button>
        </template>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section v-if="isModelLibraryView && !isModelEditorPage" id="vehicle-models" ref="modelLibrarySection" class="model-panel">
      <div class="model-panel__header">
        <h3>车型库</h3>
        <div class="model-panel__filters">
          <el-input v-model="modelKeyword" clearable placeholder="车型 / 品牌" @keyup.enter="loadVehicleModels" />
          <el-select v-model="modelStatusFilter" @change="loadVehicleModels">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-button @click="loadVehicleModels">刷新</el-button>
        </div>
      </div>
      <el-table :data="filteredVehicleModels" row-key="id" border empty-text="暂无车型模板">
        <el-table-column label="车型" min-width="220">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.brand }} {{ row.model }} / {{ row.code }}</small>
          </template>
        </el-table-column>
        <el-table-column label="默认日租价" min-width="110">
          <template #default="{ row }">¥{{ row.defaultDailyPrice }}</template>
        </el-table-column>
        <el-table-column label="配置" min-width="160">
          <template #default="{ row }">{{ row.seats }} 座 / {{ row.beds }} 床 / {{ row.transmission }}</template>
        </el-table-column>
        <el-table-column label="状态" prop="status" min-width="100" />
        <el-table-column label="操作" min-width="100">
          <template #default="{ row }">
            <el-button link type="primary" @click="openModelEditor(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section v-if="isVehicleLibraryView" class="inventory-panel">
      <div class="inventory-panel__header">
        <div>
          <h3>车辆库存日历</h3>
          <p class="muted">按门店和日期汇总订单占用、维修预留、运营锁定与可出租天数。</p>
        </div>
        <div class="inventory-panel__filters">
          <el-date-picker
            v-model="inventoryDateRange"
            type="daterange"
            range-separator="至"
            start-placeholder="开始日期"
            end-placeholder="结束日期"
            value-format="YYYY-MM-DD"
          />
          <el-cascader
            v-model="inventoryStoreSelection"
            :options="storeTreeOptions"
            :props="storeCascaderProps"
            clearable
            placeholder="全部门店"
            @change="handleInventoryStoreChange"
          />
          <el-button type="primary" :loading="inventoryLoading" @click="loadInventoryCalendar">刷新日历</el-button>
        </div>
      </div>

      <div class="inventory-summary">
        <div>
          <span>车辆数</span>
          <strong>{{ inventoryCalendar.summary.vehicleCount }}</strong>
        </div>
        <div>
          <span>可租车日</span>
          <strong>{{ inventoryCalendar.summary.availableDays }}</strong>
        </div>
        <div>
          <span>订单占用</span>
          <strong>{{ inventoryCalendar.summary.occupiedDays }}</strong>
        </div>
        <div>
          <span>调拨在途</span>
          <strong>{{ inventoryCalendar.summary.inTransitDays }}</strong>
        </div>
        <div>
          <span>维修整备</span>
          <strong>{{ inventoryCalendar.summary.maintenanceDays }}</strong>
        </div>
        <div>
          <span>运营锁定</span>
          <strong>{{ inventoryCalendar.summary.lockedDays }}</strong>
        </div>
        <div>
          <span>利用率</span>
          <strong>{{ inventoryCalendar.summary.utilizationRate }}%</strong>
        </div>
      </div>

      <div class="inventory-breakdown" v-if="inventoryCalendar.summary.utilizationBreakdown.length > 0">
        <div
          v-for="item in inventoryCalendar.summary.utilizationBreakdown"
          :key="item.status"
          class="inventory-breakdown__item"
        >
          <div class="inventory-breakdown__top">
            <span>{{ item.label }}</span>
            <strong>{{ item.percentage }}%</strong>
          </div>
          <div class="inventory-breakdown__bar">
            <span :style="{ width: `${Math.min(Math.max(item.percentage, 0), 100)}%` }" />
          </div>
          <small class="muted">{{ item.days }} 个车日</small>
        </div>
      </div>

      <div class="inventory-alerts" v-if="inventoryCalendar.summary.storeRiskAlerts.length > 0">
        <el-alert
          v-for="alert in inventoryCalendar.summary.storeRiskAlerts"
          :key="`${alert.storeId}-${alert.code}`"
          :type="alert.level === 'warning' ? 'warning' : 'info'"
          :closable="false"
          :title="alert.message"
          show-icon
        >
          <template #default>
            <span>{{ alert.storeName || alert.storeId }}：{{ alert.value }}% / 阈值 {{ alert.threshold }}%</span>
          </template>
        </el-alert>
      </div>

      <section
        v-if="inventoryCalendar.summary.transferFlowSummary.transferCount > 0"
        class="transfer-flow-panel"
      >
        <div class="section-heading section-heading--stacked">
          <div>
            <h4>调拨流程状态</h4>
            <p class="muted">基于当前日历范围内真实调拨记录统计，不自动改变车辆或门店状态。</p>
          </div>
          <div class="transfer-flow-kpis">
            <span>调拨 {{ inventoryCalendar.summary.transferFlowSummary.transferCount }}</span>
            <span>车辆 {{ inventoryCalendar.summary.transferFlowSummary.vehicleCount }}</span>
            <span>路线 {{ inventoryCalendar.summary.transferFlowSummary.routeCount }}</span>
            <span>在途车日 {{ inventoryCalendar.summary.transferFlowSummary.inTransitVehicleDays }}</span>
          </div>
        </div>
        <div
          v-if="inventoryCalendar.summary.transferFlowSummary.statusBreakdown.length > 0"
          class="transfer-flow-status"
        >
          <el-tag
            v-for="item in inventoryCalendar.summary.transferFlowSummary.statusBreakdown"
            :key="item.status"
            :type="getTransferFlowStatusTagType(item.status)"
          >
            {{ item.label }} {{ item.count }} 次 / {{ item.percentage }}%
          </el-tag>
        </div>
        <el-table
          v-if="inventoryCalendar.summary.transferFlowSummary.routeRecords.length > 0"
          :data="inventoryCalendar.summary.transferFlowSummary.routeRecords"
          row-key="routeKey"
          border
          size="small"
          empty-text="暂无调拨路线数据"
        >
          <el-table-column label="调拨路线" min-width="220">
            <template #default="{ row }">
              <strong>{{ row.routeLabel }}</strong>
              <small class="muted">最近计划 {{ formatDateTime(row.latestScheduledAt) }} / 完成 {{ formatDateTime(row.latestTransferredAt) }}</small>
            </template>
          </el-table-column>
          <el-table-column label="调拨 / 车辆 / 在途车日" min-width="150">
            <template #default="{ row }">{{ row.transferCount }} / {{ row.vehicleCount }} / {{ row.inTransitVehicleDays }}</template>
          </el-table-column>
          <el-table-column label="流程状态" min-width="220">
            <template #default="{ row }">
              <div class="transfer-flow-status compact">
                <el-tag
                  v-for="item in row.statusBreakdown"
                  :key="`${row.routeKey}-${item.status}`"
                  size="small"
                  :type="getTransferFlowStatusTagType(item.status)"
                >
                  {{ item.label }} {{ item.count }}
                </el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="调拨后状态" min-width="160">
            <template #default="{ row }">{{ formatStatusCountRecord(row.statusAfterTransferCounts) }}</template>
          </el-table-column>
          <el-table-column label="原因" min-width="180">
            <template #default="{ row }">{{ row.reasons.join('、') || '-' }}</template>
          </el-table-column>
        </el-table>
      </section>

      <el-table
        v-if="inventoryCalendar.summary.storeBreakdown.length > 0"
        :data="inventoryCalendar.summary.storeBreakdown"
        row-key="storeId"
        border
        size="small"
        empty-text="暂无门店利用率数据"
      >
        <el-table-column label="门店" min-width="180">
          <template #default="{ row }">
            <strong>{{ row.storeName || row.storeId }}</strong>
            <small class="muted">{{ row.cityName || row.cityId }}</small>
          </template>
        </el-table-column>
        <el-table-column label="车辆数" prop="vehicleCount" min-width="80" />
        <el-table-column label="总车日" prop="totalVehicleDays" min-width="80" />
        <el-table-column label="订单占用" prop="occupiedDays" min-width="90" />
        <el-table-column label="可租车日" prop="availableDays" min-width="90" />
        <el-table-column label="调拨/整备/锁定" min-width="130">
          <template #default="{ row }">
            {{ row.inTransitDays || 0 }} / {{ row.maintenanceDays }} / {{ row.lockedDays }}
          </template>
        </el-table-column>
        <el-table-column label="利用率" min-width="100">
          <template #default="{ row }">
            <el-tag :type="row.utilizationRate > 0 ? 'warning' : 'info'">{{ row.utilizationRate }}%</el-tag>
          </template>
        </el-table-column>
      </el-table>

      <el-table
        v-if="inventoryCalendar.summary.vehicleUtilization.length > 0"
        :data="inventoryCalendar.summary.vehicleUtilization"
        row-key="vehicleId"
        border
        size="small"
        empty-text="暂无车辆利用率明细"
      >
        <el-table-column label="车辆利用率明细" min-width="220">
          <template #default="{ row }">
            <strong>{{ row.vehicleName || row.vehicleId }}</strong>
            <small class="muted">{{ row.licensePlate || '未录入车牌' }} / {{ row.storeName }}</small>
          </template>
        </el-table-column>
        <el-table-column label="订单占用率" min-width="110">
          <template #default="{ row }">
            <el-tag :type="row.utilizationRate > 0 ? 'warning' : 'info'">{{ row.utilizationRate }}%</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="可租率" min-width="100">
          <template #default="{ row }">{{ row.availableRate }}%</template>
        </el-table-column>
        <el-table-column label="非订单占用率" min-width="130">
          <template #default="{ row }">
            <el-tag :type="getVehicleUtilizationTagType(row.nonOrderBlockedRate)">{{ row.nonOrderBlockedRate }}%</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="车日构成" min-width="180">
          <template #default="{ row }">
            {{ row.occupiedDays }} / {{ row.availableDays }} / {{ row.nonOrderBlockedDays }}
            <small class="muted">订单 / 可租 / 非订单占用</small>
          </template>
        </el-table-column>
      </el-table>

      <el-table
        v-loading="inventoryLoading"
        :data="inventoryCalendar.vehicles"
        row-key="id"
        border
        empty-text="暂无库存日历数据"
      >
        <el-table-column label="车辆" min-width="220" fixed>
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.licensePlate || '-' }} / {{ row.storeName }}</small>
          </template>
        </el-table-column>
        <el-table-column v-for="day in inventoryCalendar.days" :key="day.date" :label="day.date" min-width="130">
          <template #default="{ row }">
            <el-tag size="small" :type="getInventoryDayTagType(getInventoryDay(row, day.date)?.status)">
              {{ getInventoryDayStatusLabel(getInventoryDay(row, day.date)?.status) }}
            </el-tag>
            <small class="muted">{{ getInventoryDayHint(getInventoryDay(row, day.date)) }}</small>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section v-if="isVehicleLibraryView" id="vehicles-library" ref="vehicleLibrarySection" class="vehicle-library-panel">
      <div class="vehicle-library-panel__header">
        <div>
          <h3>车辆库</h3>
          <p class="muted">车辆实体、车牌 VIN、门店归属、资源状态、锁定与车联网就绪度。</p>
        </div>
      </div>
      <el-table v-loading="loading" :data="vehicles" row-key="id" border empty-text="暂无车辆数据">
        <el-table-column label="车辆" min-width="240">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.brand }} {{ row.model }}</small>
            <small class="muted">{{ row.licensePlate || '未录入车牌' }} / {{ row.vin || '未录入 VIN' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="门店" min-width="160">
          <template #default="{ row }">{{ row.store.name }}</template>
        </el-table-column>
        <el-table-column label="来源" min-width="130">
          <template #default="{ row }">{{ getVehicleSourceTypeLabel(row.sourceType) }}</template>
        </el-table-column>
        <el-table-column label="证照" min-width="220">
          <template #default="{ row }">
            <span>{{ row.operationCertificateNo || '未录入运营证' }}</span>
            <small class="muted">保险 {{ row.insuranceStatus || '-' }} / 年检 {{ row.inspectionExpireAt || '-' }}</small>
          </template>
        </el-table-column>
        <el-table-column label="日租价" min-width="100">
          <template #default="{ row }">¥{{ row.dailyPrice }}</template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 'available' ? 'success' : 'warning'">{{ row.status }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="车联网" min-width="190">
          <template #default="{ row }">
            <el-tag :type="row.summary.telematicsReadiness.ready ? 'success' : 'warning'">
              {{ row.summary.telematicsReadiness.ready ? '设备就绪' : '待联调' }}
            </el-tag>
            <small class="muted">
              {{ row.telematicsProvider || '未选服务商' }} / {{ row.telematicsDeviceId || '未绑定设备' }}
            </small>
          </template>
        </el-table-column>
        <el-table-column label="摘要" min-width="210">
          <template #default="{ row }">
            <div>锁定 {{ row.summary.activeLockCount }} / 订单 {{ row.summary.orderCount }} / 托管 {{ row.summary.hostingBindingCount }}</div>
            <small class="muted">
              里程 {{ row.summary.latestMileage === null ? '暂无' : `${row.summary.latestMileage} 公里` }}
              <template v-if="row.summary.riskAlerts.length"> / 提示 {{ row.summary.riskAlerts.length }}</template>
            </small>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="220" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="loadDetail(row)">详情</el-button>
            <el-button link type="primary" @click="openProfile(row)">资料</el-button>
            <el-button link type="warning" :loading="activeVehicleId === row.id" @click="openOperations(row, 'status')">运营处置</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-drawer v-model="detailVisible" size="620px" title="车辆详情">
      <div v-if="selectedVehicle" class="drawer-stack">
        <section>
          <h3>{{ selectedVehicle.name }}</h3>
          <p class="muted">{{ selectedVehicle.licensePlate || '-' }} / {{ selectedVehicle.vin || '-' }}</p>
          <p class="muted">{{ selectedVehicle.store.cityName }} / {{ selectedVehicle.store.name }}</p>
        </section>
        <section v-if="selectedVehicle.summary.riskAlerts.length > 0" class="vehicle-profile-alerts">
          <h4>档案健康提示</h4>
          <el-alert
            v-for="alert in selectedVehicle.summary.riskAlerts"
            :key="alert.code"
            :type="getVehicleRiskAlertType(alert.level)"
            show-icon
            :closable="false"
            :title="alert.message"
          >
            <template #default>
              <span>{{ alert.metric }}：{{ alert.value === null || alert.value === '' ? '待补录' : alert.value }}</span>
            </template>
          </el-alert>
        </section>
        <section class="vehicle-profile-alerts">
          <h4>车联网准备度</h4>
          <el-alert
            :type="selectedVehicle.summary.telematicsReadiness.ready ? 'success' : 'warning'"
            show-icon
            :closable="false"
            :title="selectedVehicle.summary.telematicsReadiness.ready ? '车辆设备绑定与事件样例已就绪' : '车辆设备仍需联调'"
          >
            <template #default>
              <span>
                {{ selectedVehicle.summary.telematicsReadiness.provider || '未选服务商' }} /
                {{ selectedVehicle.summary.telematicsReadiness.deviceId || '未绑定设备' }} /
                {{ selectedVehicle.summary.telematicsReadiness.bindingStatus }}
              </span>
            </template>
          </el-alert>
          <el-alert
            v-for="item in selectedVehicle.summary.telematicsReadiness.missing"
            :key="item.code"
            type="warning"
            show-icon
            :closable="false"
            :title="item.message"
          >
            <template #default>
              <span>{{ item.metric }}</span>
            </template>
          </el-alert>
        </section>
        <section>
          <div class="section-heading">
            <h4>不可售日历</h4>
            <div class="section-heading__actions">
              <span class="muted section-heading__hint">{{ lockEditingEnabled ? '编辑模式：可单选或多选不可售日期' : '查看模式：点击日期查看当天安排' }}</span>
              <el-button size="small" @click="lockEditingEnabled = !lockEditingEnabled">
                {{ lockEditingEnabled ? '完成选择' : '编辑日期' }}
              </el-button>
              <el-button size="small" type="primary" plain @click="openOperations(selectedVehicle, 'lock')">统一处置页</el-button>
            </div>
          </div>
          <el-calendar v-model="lockCalendarDisplayDate" class="lock-calendar">
            <template #date-cell="{ data }">
              <button
                type="button"
                class="lock-calendar__cell"
                :class="{
                  'lock-calendar__cell--active': selectedLockDate === data.day,
                  'lock-calendar__cell--locked': getLockEntriesForDate(data.day).length > 0,
                  'lock-calendar__cell--selected': pendingLockDates.includes(data.day)
                }"
                @click="handleLockCalendarClick(data.day)"
              >
                <span class="lock-calendar__day">{{ data.day.slice(8) }}</span>
                <span v-if="getLockEntriesForDate(data.day).length" class="lock-calendar__count">
                  {{ getLockEntriesForDate(data.day).length }} 条
                </span>
              </button>
            </template>
          </el-calendar>
        </section>
        <section v-if="lockEditingEnabled" class="lock-editor-panel">
          <div class="lock-editor-panel__header">
            <h4>批量设置不可售</h4>
            <span class="muted">已选 {{ selectedLockDateLabels.length }} 天</span>
          </div>
          <div class="form-grid single">
            <label>锁定类型
              <el-select v-model="manualLockForm.lockType">
                <el-option label="手动不可售" value="manual_unavailable" />
                <el-option label="维修预留" value="maintenance" />
                <el-option label="运营预留" value="reserved" />
              </el-select>
            </label>
            <label>原因<el-input v-model="manualLockForm.reason" placeholder="例如：节前整备、保养检修、活动预留" /></label>
          </div>
          <div v-if="selectedLockDateLabels.length" class="tag-list">
            <el-tag v-for="date in selectedLockDateLabels" :key="date" closable @close="togglePendingLockDate(date)">
              {{ date }}
            </el-tag>
          </div>
          <div class="drawer-actions">
            <el-button @click="pendingLockDates = []">清空日期</el-button>
            <el-button type="primary" :loading="activeVehicleId === selectedVehicle?.id" @click="handleCalendarLockSubmit">保存不可售</el-button>
          </div>
        </section>
        <section>
          <h4>{{ selectedLockDate ? `${selectedLockDate} 不可售安排` : '不可售明细' }}</h4>
          <el-table :data="selectedLockDateEntries" row-key="id" border empty-text="所选日期暂无锁定">
            <el-table-column label="类型" min-width="120">
              <template #default="{ row }">
                <el-tag size="small" :type="getLockTagType(row.lockType)">{{ getLockTypeLabel(row.lockType) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="开始" min-width="170">
              <template #default="{ row }">{{ formatDateTime(row.startDate) }}</template>
            </el-table-column>
            <el-table-column label="结束" min-width="170">
              <template #default="{ row }">{{ formatDateTime(row.endDate) }}</template>
            </el-table-column>
            <el-table-column label="原因" prop="reason" min-width="160" />
            <el-table-column label="操作" min-width="90">
              <template #default="{ row }">
                <el-button v-if="!row.releasedAt" link type="danger" :loading="activeVehicleId === selectedVehicle?.id" @click="handleReleaseLock(row.id)">
                  释放
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>
        <section>
          <h4>运营记录</h4>
          <el-table :data="selectedVehicle.operationRecords || []" row-key="id" border empty-text="暂无记录">
            <el-table-column label="类型" prop="recordType" min-width="100" />
            <el-table-column label="标题" prop="title" min-width="160" />
            <el-table-column label="状态" prop="status" min-width="100" />
            <el-table-column label="费用" min-width="90">
              <template #default="{ row }">¥{{ row.cost }}</template>
            </el-table-column>
            <el-table-column label="时间" prop="occurredAt" min-width="170" />
          </el-table>
        </section>
        <section>
          <h4>调拨记录</h4>
          <el-table :data="selectedVehicle.transferRecords || []" row-key="id" border empty-text="暂无调拨记录">
            <el-table-column label="原门店" min-width="130">
              <template #default="{ row }">{{ row.fromStoreName || row.fromStoreId }}</template>
            </el-table-column>
            <el-table-column label="目标门店" min-width="130">
              <template #default="{ row }">{{ row.toStoreName || row.toStoreId }}</template>
            </el-table-column>
            <el-table-column label="调拨后状态" prop="statusAfterTransfer" min-width="110" />
            <el-table-column label="原因" prop="reason" min-width="160" />
            <el-table-column label="调拨时间" prop="transferredAt" min-width="170" />
          </el-table>
        </section>
        <section class="vehicle-overview">
          <h4>车辆摘要</h4>
          <div class="vehicle-overview__grid">
            <div>
              <span class="vehicle-overview__label">房车类型</span>
              <strong>{{ getVehicleTypeLabel(selectedVehicle.type) }}</strong>
            </div>
            <div>
              <span class="vehicle-overview__label">车辆来源</span>
              <strong>{{ getVehicleSourceTypeLabel(selectedVehicle.sourceType) }}</strong>
            </div>
            <div>
              <span class="vehicle-overview__label">日租价</span>
              <strong>¥{{ selectedVehicle.dailyPrice }}</strong>
            </div>
            <div>
              <span class="vehicle-overview__label">配置</span>
              <strong>{{ selectedVehicle.seats }} 座 / {{ selectedVehicle.beds }} 床 / {{ selectedVehicle.transmission }}</strong>
            </div>
            <div>
              <span class="vehicle-overview__label">最新里程</span>
              <strong>{{ selectedVehicle.summary.latestMileage === null ? '暂无' : `${selectedVehicle.summary.latestMileage} 公里` }}</strong>
            </div>
            <div>
              <span class="vehicle-overview__label">最近记录</span>
              <strong>{{ formatDateTime(selectedVehicle.summary.latestOperationAt) }}</strong>
            </div>
          </div>
        </section>
      </div>
    </el-drawer>

    <el-drawer v-model="profileVisible" size="680px" title="车辆资料">
      <div class="drawer-stack">
        <section class="model-hint">
          <div>
            <h4>所属门店</h4>
            <p class="muted">{{ selectedProfileStoreLabel }}</p>
          </div>
          <div>
            <h4>房车类型</h4>
            <el-select v-model="profileForm.type" placeholder="请选择房车类型"><el-option v-if="profileForm.type && !isVehicleType(profileForm.type)" :value="profileForm.type" :label="getVehicleTypeLabel(profileForm.type)" disabled />
              <el-option-group v-for="group in VEHICLE_TYPE_GROUPS" :key="group.label" :label="group.label"><el-option v-for="option in group.options" :key="option.value" :label="option.label" :value="option.value" /></el-option-group>
            </el-select>
          </div>
        </section>
        <div class="form-grid">
        <label>所属门店
          <el-cascader
            v-model="profileStoreSelection"
            class="full-width"
            :options="storeTreeOptions"
            :props="storeCascaderProps"
            filterable
            clearable
            placeholder="请选择城市和门店"
            @change="handleProfileStoreChange"
          />
        </label>
        <label>车辆名称<el-input v-model="profileForm.name" /></label>
        <label>品牌<el-input v-model="profileForm.brand" /></label>
        <label>型号<el-input v-model="profileForm.model" /></label>
        <label>日租价<el-input-number v-model="profileForm.dailyPrice" :min="0" /></label>
        <label>座位<el-input-number v-model="profileForm.seats" :min="0" /></label>
        <label>床位<el-input-number v-model="profileForm.beds" :min="0" /></label>
        <label>变速箱<el-input v-model="profileForm.transmission" /></label>
        <label>燃料<el-input v-model="profileForm.fuelType" /></label>
        <label>车牌<el-input v-model="profileForm.licensePlate" /></label>
        <label>VIN<el-input v-model="profileForm.vin" /></label>
        <label>业务用途<el-select v-model="profileForm.businessUses" multiple><el-option v-for="item in businessUses" :key="item.value" :value="item.value" :label="item.label" /></el-select></label>
        <label>来源
          <el-select v-model="profileForm.sourceType">
            <el-option v-for="option in VEHICLE_SOURCE_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </label>
        <label>运营证号<el-input v-model="profileForm.operationCertificateNo" /></label>
        <label>保险状态<el-input v-model="profileForm.insuranceStatus" /></label>
        <label>保险到期<el-date-picker v-model="profileForm.insuranceExpireAt" type="date" value-format="YYYY-MM-DD" /></label>
        <label>年检到期<el-date-picker v-model="profileForm.inspectionExpireAt" type="date" value-format="YYYY-MM-DD" /></label>
        <label>下次维保<el-date-picker v-model="profileForm.nextMaintenanceAt" type="date" value-format="YYYY-MM-DD" /></label>
        <label>资产归属<el-input v-model="profileForm.assetOwner" /></label>
        <label>车联网服务商<el-input v-model="profileForm.telematicsProvider" placeholder="如：iot_vendor" /></label>
        <label>设备编号<el-input v-model="profileForm.telematicsDeviceId" placeholder="请输入 IMEI / SN" /></label>
        <label>绑定状态
          <el-select v-model="profileForm.telematicsBindingStatus">
            <el-option label="未绑定" value="unbound" />
            <el-option label="待验收" value="pending" />
            <el-option label="已绑定" value="bound" />
            <el-option label="已暂停" value="suspended" />
          </el-select>
        </label>
        <label>设备激活时间<el-date-picker v-model="profileForm.telematicsActivatedAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss.000Z" /></label>
        <label>最近事件时间<el-date-picker v-model="profileForm.telematicsLastEventAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss.000Z" /></label>
        <label>封面图上传
          <input ref="profileCoverInput" class="file-input" type="file" accept="image/*" @change="handleProfileCoverUpload" />
        </label>
        <div class="full asset-preview" v-if="profileForm.image">
          <img :src="profileForm.image" alt="车辆封面图预览" />
          <div class="asset-preview__actions">
            <el-button link type="primary" @click="replaceProfileImage">替换</el-button>
            <el-button link type="danger" @click="clearProfileCover">移除</el-button>
          </div>
        </div>
        <label class="full">描述富文本
          <div class="rich-editor">
            <div class="rich-editor__toolbar">
              <small>图片可多选上传，插入后可拖动调整位置。</small>
              <el-button size="small" @mousedown.prevent @click="applyProfileRichText('bold')">B</el-button>
              <el-button size="small" @mousedown.prevent @click="applyProfileRichText('italic')">I</el-button>
              <el-button size="small" @mousedown.prevent @click="applyProfileRichText('insertUnorderedList')">• 列表</el-button>
              <el-button size="small" @mousedown.prevent @click="triggerProfileEditorUpload('image')">图片</el-button>
              <el-button size="small" @mousedown.prevent @click="triggerProfileEditorUpload('video')">视频</el-button>
              <el-button size="small" @mousedown.prevent @click="clearProfileDescription">清空</el-button>
            </div>
            <div
              ref="profileDescriptionEditor"
              class="rich-editor__content"
              contenteditable="true"
              @dragstart="richImageDrag.start" @dragover="richImageDrag.over" @drop="richImageDrag.drop($event, syncProfileDescription)" @dragend="richImageDrag.end"
              @input="syncProfileDescription"
              @blur="syncProfileDescription"
              @keyup="saveProfileDescriptionSelection"
              @mouseup="saveProfileDescriptionSelection"
              @focus="saveProfileDescriptionSelection"
            ></div>
            <input ref="profileEditorImageInput" class="hidden-file-input" type="file" accept="image/*" multiple @change="handleProfileEditorUpload" />
            <input ref="profileEditorVideoInput" class="hidden-file-input" type="file" accept="video/*" @change="handleProfileEditorUpload" />
          </div>
        </label>
        <label class="full">图片库
          <input class="file-input" type="file" accept="image/*" multiple @change="handleProfileImagesUpload" />
          <div class="asset-gallery">
              <div v-for="(image, index) in profileImageList" :key="`${image}-${index}`" class="asset-gallery__item" draggable="true" @dragstart="startProfileImageDrag(index)" @dragend="profileImageDragIndex = null" @dragover.prevent @drop="dropProfileImage(index)">
              <img :src="image" alt="车辆图片" />
              <div class="asset-gallery__actions">
                <el-button link type="primary" @click="setProfileCover(image)">设为封面</el-button>
                <el-button link type="danger" @click="removeProfileImage(index)">删除</el-button>
              </div>
            </div>
          </div>
        </label>
        <div class="full structured-field">
          <span class="structured-field__label">配置</span>
          <el-checkbox-group v-model="profileFeatureSelections" @change="syncProfileFeatureText">
            <el-checkbox v-for="option in VEHICLE_FEATURE_OPTIONS" :key="option" :label="option">{{ option }}</el-checkbox>
          </el-checkbox-group>
          <div class="structured-field__custom">
            <el-input v-model="profileFeatureDraft" placeholder="输入自定义配置后回车或点击添加" @keyup.enter="addProfileFeature" />
            <el-button @click="addProfileFeature">添加配置</el-button>
          </div>
          <div v-if="profileFeatureCustomItems.length" class="tag-list">
            <el-tag v-for="item in profileFeatureCustomItems" :key="item" closable @close="removeProfileFeature(item)">{{ item }}</el-tag>
          </div>
        </div>
        <div class="full structured-field">
          <span class="structured-field__label">标签</span>
          <el-checkbox-group v-model="profileTagSelections" @change="syncProfileTagText">
            <el-checkbox v-for="option in VEHICLE_TAG_OPTIONS" :key="option" :label="option">{{ option }}</el-checkbox>
          </el-checkbox-group>
          <div class="structured-field__custom">
            <el-input v-model="profileTagDraft" placeholder="输入自定义标签后回车或点击添加" @keyup.enter="addProfileTag" />
            <el-button @click="addProfileTag">添加标签</el-button>
          </div>
          <div v-if="profileTagCustomItems.length" class="tag-list">
            <el-tag v-for="item in profileTagCustomItems" :key="item" closable @close="removeProfileTag(item)">{{ item }}</el-tag>
          </div>
        </div>
        <label class="full">后台备注<el-input v-model="profileForm.adminNotes" type="textarea" :rows="3" /></label>
        <label class="full">变更原因<el-input v-model="profileForm.reason" /></label>
        <div v-if="commissionEnabled" class="full structured-field">
          <span class="structured-field__label">分润收费项</span>
          <el-alert type="info" :closable="false" title="未勾选的收费项默认参与分润；仅勾选‘不参与分润’的项目会从分润基数排除。" />
          <el-alert v-if="commissionRuleError" type="error" :closable="false" :title="commissionRuleError" />
          <div v-for="rule in commissionFeeRules" :key="rule.feeType" class="commission-fee-rule">
            <span>{{ rule.label }}</span>
            <el-checkbox v-model="rule.excludeFromCommission" :disabled="commissionRuleSaving" @change="saveVehicleCommissionFeeRule(rule)">不参与分润</el-checkbox>
          </div>
        </div>
        </div>
      </div>
      <div class="drawer-actions">
        <el-button @click="profileVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleProfileSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="operationsVisible" size="760px" title="车辆运营处置">
      <div v-if="selectedVehicle" class="drawer-stack">
        <section class="operation-hero">
          <div>
            <h3>{{ selectedVehicle.name }}</h3>
            <p class="muted">{{ selectedVehicle.licensePlate || '-' }} / {{ selectedVehicle.vin || '-' }}</p>
            <p class="muted">{{ selectedVehicle.store.cityName }} / {{ selectedVehicle.store.name }}</p>
          </div>
          <div class="operation-hero__meta">
            <el-tag :type="selectedVehicle.status === 'available' ? 'success' : 'warning'">{{ getVehicleStatusLabel(selectedVehicle.status) }}</el-tag>
            <span class="muted">锁定 {{ selectedVehicle.summary.activeLockCount }} / 订单 {{ selectedVehicle.summary.orderCount }} / 托管 {{ selectedVehicle.summary.hostingBindingCount }}</span>
          </div>
        </section>

        <section v-if="vehicleRecentOrders.length" class="operations-orders">
          <h4>最近订单联动</h4>
          <div class="order-chip-list">
            <article v-for="order in vehicleRecentOrders" :key="order.id" class="order-chip">
              <div class="order-chip__top">
                <strong>{{ order.orderNo }}</strong>
                <el-tag size="small" type="info">{{ getOrderStatusLabel(order.status) }}</el-tag>
              </div>
              <small class="muted">{{ order.customerName || '未命名客户' }}</small>
              <small class="muted">{{ formatDateTime(order.pickupTime) }} - {{ formatDateTime(order.returnTime) }}</small>
            </article>
          </div>
        </section>

        <el-tabs v-model="operationsTab" class="operations-tabs">
          <el-tab-pane label="状态调整" name="status">
            <div class="drawer-stack">
              <section class="status-card">
                <div>
                  <h4>系统建议</h4>
                  <p class="muted">建议状态：{{ getVehicleStatusLabel(vehicleStatusRecommendation.status) }}</p>
                </div>
                <p class="status-card__reason">{{ vehicleStatusRecommendation.reason }}</p>
              </section>
              <div class="form-grid single">
                <label>目标状态
                  <el-select v-model="vehicleStatusForm.status">
                    <el-option v-for="option in VEHICLE_STATUS_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
                  </el-select>
                </label>
                <label>调整原因<el-input v-model="vehicleStatusForm.reason" placeholder="请记录状态调整原因，便于后续审计和追踪" /></label>
              </div>
              <div class="drawer-actions">
                <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleVehicleStatusSubmit">保存状态</el-button>
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="不可售日历" name="lock">
            <div class="drawer-stack">
              <section class="section-heading section-heading--stacked">
                <div>
                  <h4>选择不可售日期</h4>
                  <p class="muted">点击日历可单选或多选日期，系统会按连续日期自动合并为不可售批次。</p>
                </div>
                <el-button size="small" @click="lockEditingEnabled = !lockEditingEnabled">
                  {{ lockEditingEnabled ? '完成选择' : '开始选择' }}
                </el-button>
              </section>
              <el-calendar v-model="lockCalendarDisplayDate" class="lock-calendar">
                <template #date-cell="{ data }">
                  <button
                    type="button"
                    class="lock-calendar__cell"
                    :class="{
                      'lock-calendar__cell--active': selectedLockDate === data.day,
                      'lock-calendar__cell--locked': getLockEntriesForDate(data.day).length > 0,
                      'lock-calendar__cell--selected': pendingLockDates.includes(data.day)
                    }"
                    @click="handleLockCalendarClick(data.day)"
                  >
                    <span class="lock-calendar__day">{{ data.day.slice(8) }}</span>
                    <span v-if="getLockEntriesForDate(data.day).length" class="lock-calendar__count">
                      {{ getLockEntriesForDate(data.day).length }} 条
                    </span>
                  </button>
                </template>
              </el-calendar>
              <section class="lock-editor-panel">
                <div class="lock-editor-panel__header">
                  <h4>批量设置</h4>
                  <span class="muted">已选 {{ selectedLockDateLabels.length }} 天</span>
                </div>
                <div class="form-grid single">
                  <label>锁定类型
                    <el-select v-model="manualLockForm.lockType">
                      <el-option label="手动不可售" value="manual_unavailable" />
                      <el-option label="维修预留" value="maintenance" />
                      <el-option label="运营预留" value="reserved" />
                    </el-select>
                  </label>
                  <label>原因<el-input v-model="manualLockForm.reason" placeholder="例如：保养检修、节前整备、合作活动占用" /></label>
                </div>
                <div v-if="selectedLockDateLabels.length" class="tag-list">
                  <el-tag v-for="date in selectedLockDateLabels" :key="date" closable @close="togglePendingLockDate(date)">{{ date }}</el-tag>
                </div>
                <div class="drawer-actions">
                  <el-button @click="pendingLockDates = []">清空日期</el-button>
                  <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleCalendarLockSubmit">保存不可售</el-button>
                </div>
              </section>
              <section>
                <h4>{{ selectedLockDate ? `${selectedLockDate} 不可售安排` : '不可售明细' }}</h4>
                <el-table :data="selectedLockDateEntries" row-key="id" border empty-text="所选日期暂无锁定">
                  <el-table-column label="类型" min-width="120">
                    <template #default="{ row }">
                      <el-tag size="small" :type="getLockTagType(row.lockType)">{{ getLockTypeLabel(row.lockType) }}</el-tag>
                    </template>
                  </el-table-column>
                  <el-table-column label="开始" min-width="170">
                    <template #default="{ row }">{{ formatDateTime(row.startDate) }}</template>
                  </el-table-column>
                  <el-table-column label="结束" min-width="170">
                    <template #default="{ row }">{{ formatDateTime(row.endDate) }}</template>
                  </el-table-column>
                  <el-table-column label="原因" prop="reason" min-width="160" />
                  <el-table-column label="操作" min-width="90">
                    <template #default="{ row }">
                      <el-button v-if="!row.releasedAt" link type="danger" :loading="activeVehicleId === selectedVehicle?.id" @click="handleReleaseLock(row.id)">
                        释放
                      </el-button>
                    </template>
                  </el-table-column>
                </el-table>
              </section>
            </div>
          </el-tab-pane>

          <el-tab-pane label="运营记录" name="record">
            <div class="drawer-stack">
              <div class="form-grid single">
                <label>记录类型
                  <el-select v-model="operationRecordForm.recordType">
                    <el-option label="维保" value="maintenance" />
                    <el-option label="清洁" value="cleaning" />
                    <el-option label="事故" value="accident" />
                    <el-option label="年检" value="inspection" />
                  </el-select>
                </label>
                <label>标题<el-input v-model="operationRecordForm.title" /></label>
                <label>记录状态
                  <el-select v-model="operationRecordForm.status">
                    <el-option v-for="option in OPERATION_RECORD_STATUS_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
                  </el-select>
                </label>
                <label>发生时间<el-date-picker v-model="operationRecordForm.occurredAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
                <label>费用<el-input-number v-model="operationRecordForm.cost" :min="0" /></label>
                <label>里程<el-input-number v-model="operationRecordForm.mileage" :min="0" /></label>
                <label>处理人<el-input v-model="operationRecordForm.handlerName" /></label>
                <label>说明<el-input v-model="operationRecordForm.description" type="textarea" :rows="4" placeholder="请记录处理过程、备件、异常点和后续跟进" /></label>
                <label class="full">附件资料
                  <input ref="operationAttachmentInput" class="file-input" type="file" multiple @change="handleOperationAttachmentUpload" />
                </label>
                <div v-if="operationAttachmentUrls.length" class="asset-links">
                  <article v-for="url in operationAttachmentUrls" :key="url" class="asset-links__item">
                    <el-button link type="primary" @click="openUploadedAsset(url)">打开附件</el-button>
                    <small class="muted">{{ url }}</small>
                    <el-button link type="danger" @click="removeOperationAttachment(url)">移除</el-button>
                  </article>
                </div>
              </div>
              <div class="drawer-actions">
                <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleOperationRecordSubmit">保存记录</el-button>
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="车辆调拨" name="transfer">
            <div class="form-grid single">
              <label>目标门店
                <el-cascader
                  v-model="transferStoreSelection"
                  class="full-width"
                  :options="transferStoreTreeOptions"
                  :props="storeCascaderProps"
                  filterable
                  clearable
                  placeholder="请选择目标城市和门店"
                  @change="handleTransferStoreChange"
                />
              </label>
              <label>计划时间<el-date-picker v-model="transferForm.scheduledAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
              <label>调拨后状态
                <el-select v-model="transferForm.statusAfterTransfer" clearable>
                  <el-option label="保持当前" value="" />
                  <el-option v-for="option in VEHICLE_STATUS_OPTIONS.filter((item) => item.value !== 'retired')" :key="option.value" :label="option.label" :value="option.value" />
                </el-select>
              </label>
              <label>调拨原因<el-input v-model="transferForm.reason" /></label>
            </div>
            <div class="drawer-actions">
              <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleTransferSubmit">保存调拨</el-button>
            </div>
          </el-tab-pane>

          <el-tab-pane label="退役下线" name="retire">
            <div class="drawer-stack">
              <div class="form-grid single">
                <label>处理类型
                  <el-select v-model="retireForm.retireType">
                    <el-option label="退役" value="retired" />
                    <el-option label="下线" value="offline" />
                  </el-select>
                </label>
                <label>发生时间<el-date-picker v-model="retireForm.occurredAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
                <label>原因<el-input v-model="retireForm.reason" /></label>
              </div>
              <label class="full">归档说明
                <div class="rich-editor">
                  <div class="rich-editor__toolbar">
              <small>图片可多选上传，插入后可拖动调整位置。</small>
                    <el-button size="small" @mousedown.prevent @click="applyRetireRichText('bold')">B</el-button>
                    <el-button size="small" @mousedown.prevent @click="applyRetireRichText('italic')">I</el-button>
                    <el-button size="small" @mousedown.prevent @click="applyRetireRichText('insertUnorderedList')">• 列表</el-button>
                    <el-button size="small" @mousedown.prevent @click="clearRetireDescription">重置模板</el-button>
                    <el-button size="small" type="primary" plain @click="downloadRetireTemplate">下载标准模板</el-button>
                  </div>
                  <div
                    ref="retireDescriptionEditor"
                    class="rich-editor__content"
                    contenteditable="true"
                    @input="syncRetireDescription"
                    @blur="syncRetireDescription"
                    @keyup="saveRetireDescriptionSelection"
                    @mouseup="saveRetireDescriptionSelection"
                    @focus="saveRetireDescriptionSelection"
                  ></div>
                </div>
              </label>
              <label class="full">归档附件
                <input ref="retireAttachmentInput" class="file-input" type="file" multiple @change="handleRetireAttachmentUpload" />
              </label>
              <div v-if="retireAttachmentUrls.length" class="asset-links">
                <article v-for="url in retireAttachmentUrls" :key="url" class="asset-links__item">
                  <el-button link type="primary" @click="openUploadedAsset(url)">打开附件</el-button>
                  <small class="muted">{{ url }}</small>
                  <el-button link type="danger" @click="removeRetireAttachment(url)">移除</el-button>
                </article>
              </div>
              <div class="drawer-actions">
                <el-button type="danger" :loading="Boolean(activeVehicleId)" @click="handleRetireSubmit">保存处置</el-button>
              </div>
            </div>
          </el-tab-pane>
        </el-tabs>
      </div>
    </el-drawer>

    <el-drawer v-model="manualLockVisible" size="520px" title="手动不可售">
      <div class="form-grid single">
        <label>锁定类型
          <el-select v-model="manualLockForm.lockType">
            <el-option label="手动不可售" value="manual_unavailable" />
            <el-option label="维修预留" value="maintenance" />
            <el-option label="运营预留" value="reserved" />
          </el-select>
        </label>
        <label>开始时间<el-date-picker v-model="manualLockForm.startDate" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
        <label>结束时间<el-date-picker v-model="manualLockForm.endDate" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
        <label>原因<el-input v-model="manualLockForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="manualLockVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleManualLockSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="operationRecordVisible" size="560px" title="运营记录">
      <div class="form-grid single">
        <label>记录类型
          <el-select v-model="operationRecordForm.recordType">
            <el-option label="维保" value="maintenance" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="事故" value="accident" />
            <el-option label="年检" value="inspection" />
          </el-select>
        </label>
        <label>标题<el-input v-model="operationRecordForm.title" /></label>
        <label>状态<el-input v-model="operationRecordForm.status" /></label>
        <label>发生时间<el-date-picker v-model="operationRecordForm.occurredAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
        <label>费用<el-input-number v-model="operationRecordForm.cost" :min="0" /></label>
        <label>里程<el-input-number v-model="operationRecordForm.mileage" :min="0" /></label>
        <label>处理人<el-input v-model="operationRecordForm.handlerName" /></label>
        <label>说明<el-input v-model="operationRecordForm.description" type="textarea" :rows="3" /></label>
        <label>附件<el-input v-model="operationRecordForm.attachmentsText" type="textarea" :rows="3" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="operationRecordVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleOperationRecordSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="transferVisible" size="520px" title="车辆调拨">
      <div class="form-grid single">
        <label>目标门店
          <el-cascader
            v-model="transferStoreSelection"
            class="full-width"
            :options="transferStoreTreeOptions"
            :props="storeCascaderProps"
            filterable
            clearable
            placeholder="请选择目标城市和门店"
            @change="handleTransferStoreChange"
          />
        </label>
        <label>计划时间<el-date-picker v-model="transferForm.scheduledAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
        <label>调拨后状态
          <el-select v-model="transferForm.statusAfterTransfer" clearable>
            <el-option label="不变" value="" />
            <el-option label="可租" value="available" />
            <el-option label="维修" value="maintenance" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="下线" value="offline" />
          </el-select>
        </label>
        <label>调拨原因<el-input v-model="transferForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="transferVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleTransferSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="retireVisible" size="520px" title="车辆退役/下线">
      <div class="form-grid single">
        <label>处理类型
          <el-select v-model="retireForm.retireType">
            <el-option label="退役" value="retired" />
            <el-option label="下线" value="offline" />
          </el-select>
        </label>
        <label>发生时间<el-date-picker v-model="retireForm.occurredAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></label>
        <label>原因<el-input v-model="retireForm.reason" /></label>
        <label>说明<el-input v-model="retireForm.description" type="textarea" :rows="3" /></label>
        <label>附件<el-input v-model="retireForm.attachmentsText" type="textarea" :rows="3" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="retireVisible = false">取消</el-button>
        <el-button type="danger" :loading="Boolean(activeVehicleId)" @click="handleRetireSubmit">保存</el-button>
      </div>
    </el-drawer>

    <section v-if="isModelEditorPage && modelVisible" class="model-editor-page">
      <header class="model-panel__header"><h2>{{ editingModelId ? '修改车型' : '新增车型' }}</h2><el-button @click="closeModelEditor">返回车型库</el-button></header>
      <div class="drawer-stack">
        <section class="model-hint">
          <div>
            <h4>编码</h4>
            <p class="muted">{{ modelForm.code || '保存后系统生成' }}</p>
          </div>
          <div>
            <h4>房车类型</h4>
            <el-select v-model="modelForm.type" placeholder="请选择房车类型"><el-option v-if="modelForm.type && !isVehicleType(modelForm.type)" :value="modelForm.type" :label="getVehicleTypeLabel(modelForm.type)" disabled />
              <el-option-group v-for="group in VEHICLE_TYPE_GROUPS" :key="group.label" :label="group.label"><el-option v-for="option in group.options" :key="option.value" :label="option.label" :value="option.value" /></el-option-group>
            </el-select>
          </div>
        </section>
        <div class="form-grid">
          <label>名称<el-input v-model="modelForm.name" /></label>
          <label>品牌<el-input v-model="modelForm.brand" /></label>
          <label>型号<el-input v-model="modelForm.model" /></label>
          <label>默认日租价<el-input-number v-model="modelForm.defaultDailyPrice" :min="0" /></label>
          <label>座位<el-input-number v-model="modelForm.seats" :min="0" /></label>
          <label>床位<el-input-number v-model="modelForm.beds" :min="0" /></label>
          <label>变速箱<el-input v-model="modelForm.transmission" /></label>
          <label>燃料<el-input v-model="modelForm.fuelType" /></label>
          <label>状态
            <el-select v-model="modelForm.status">
              <el-option label="启用" value="active" />
              <el-option label="停用" value="disabled" />
            </el-select>
          </label>
          <label>封面图上传
            <input ref="modelCoverInput" class="file-input" type="file" accept="image/*" @change="handleModelCoverUpload" />
          </label>
          <div class="full asset-preview" v-if="modelForm.image">
            <img :src="modelForm.image" alt="封面图预览" />
            <div class="asset-preview__actions">
              <el-button link type="primary" @click="replaceModelImage">替换</el-button>
              <el-button link type="danger" @click="modelForm.image = ''">移除</el-button>
            </div>
          </div>
          <label class="full">描述富文本
            <div class="rich-editor">
              <div class="rich-editor__toolbar">
              <small>图片可多选上传，插入后可拖动调整位置。</small>
                <el-button size="small" @mousedown.prevent @click="applyRichText('bold')">B</el-button>
                <el-button size="small" @mousedown.prevent @click="applyRichText('italic')">I</el-button>
                <el-button size="small" @mousedown.prevent @click="applyRichText('insertUnorderedList')">• 列表</el-button>
                <el-button size="small" @mousedown.prevent @click="triggerModelEditorUpload('image')">图片</el-button>
                <el-button size="small" @mousedown.prevent @click="triggerModelEditorUpload('video')">视频</el-button>
                <el-button size="small" @mousedown.prevent @click="clearModelDescription">清空</el-button>
              </div>
              <div
                ref="modelDescriptionEditor"
                class="rich-editor__content"
                contenteditable="true"
                @dragstart="richImageDrag.start" @dragover="richImageDrag.over" @drop="richImageDrag.drop($event, syncModelDescription)" @dragend="richImageDrag.end"
              @input="syncModelDescription"
                @blur="syncModelDescription"
                @keyup="saveModelDescriptionSelection"
                @mouseup="saveModelDescriptionSelection"
                @focus="saveModelDescriptionSelection"
              ></div>
              <input ref="modelEditorImageInput" class="hidden-file-input" type="file" accept="image/*" multiple @change="handleModelEditorUpload" />
              <input ref="modelEditorVideoInput" class="hidden-file-input" type="file" accept="video/*" @change="handleModelEditorUpload" />
            </div>
          </label>
          <label class="full">图片库
            <input class="file-input" type="file" accept="image/*" multiple @change="handleModelImagesUpload" />
            <div class="asset-gallery">
              <div v-for="(image, index) in modelImageList" :key="`${image}-${index}`" class="asset-gallery__item" draggable="true" @dragstart="startModelImageDrag(index)" @dragend="modelImageDragIndex = null" @dragover.prevent @drop="dropModelImage(index)">
                <img :src="image" alt="车型图片" />
                <div class="asset-gallery__actions">
                  <el-button link type="primary" @click="setModelCover(image)">设为封面</el-button>
                  <el-button link type="danger" @click="removeModelImage(index)">删除</el-button>
                </div>
              </div>
            </div>
          </label>
          <div class="full structured-field">
            <span class="structured-field__label">配置</span>
            <el-checkbox-group v-model="modelFeatureSelections" @change="syncModelFeatureText">
              <el-checkbox v-for="option in VEHICLE_FEATURE_OPTIONS" :key="option" :label="option">{{ option }}</el-checkbox>
            </el-checkbox-group>
            <div class="structured-field__custom">
              <el-input v-model="modelFeatureDraft" placeholder="输入自定义配置后回车或点击添加" @keyup.enter="addModelFeature" />
              <el-button @click="addModelFeature">添加配置</el-button>
            </div>
            <div v-if="modelFeatureCustomItems.length" class="tag-list">
              <el-tag v-for="item in modelFeatureCustomItems" :key="item" closable @close="removeModelFeature(item)">{{ item }}</el-tag>
            </div>
          </div>
          <div class="full structured-field">
            <span class="structured-field__label">标签</span>
            <el-checkbox-group v-model="modelTagSelections" @change="syncModelTagText">
              <el-checkbox v-for="option in VEHICLE_TAG_OPTIONS" :key="option" :label="option">{{ option }}</el-checkbox>
            </el-checkbox-group>
            <div class="structured-field__custom">
              <el-input v-model="modelTagDraft" placeholder="输入自定义标签后回车或点击添加" @keyup.enter="addModelTag" />
              <el-button @click="addModelTag">添加标签</el-button>
            </div>
            <div v-if="modelTagCustomItems.length" class="tag-list">
              <el-tag v-for="item in modelTagCustomItems" :key="item" closable @close="removeModelTag(item)">{{ item }}</el-tag>
            </div>
          </div>
          <label class="full">变更原因<el-input v-model="modelForm.reason" /></label>
        </div>
      </div>
      <div class="drawer-actions">
        <el-button @click="closeModelEditor">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleModelSubmit">保存</el-button>
      </div>
    </section>

    <el-drawer v-model="vehicleCreateVisible" size="560px" title="新增车辆">
      <div class="form-grid single">
        <label>车型模板
          <el-select v-model="vehicleCreateForm.modelCatalogId" filterable>
            <el-option v-for="model in vehicleModels.filter(item => item.status === 'active')" :key="model.id" :label="`${model.brand} ${model.name}`" :value="model.id" />
          </el-select>
        </label>
        <label>所属门店
          <el-cascader
            v-model="vehicleCreateStoreSelection"
            class="full-width"
            :options="storeTreeOptions"
            :props="storeCascaderProps"
            filterable
            clearable
            placeholder="请选择城市和门店"
            @change="handleVehicleCreateStoreChange"
          />
        </label>
        <label>状态
          <el-select v-model="vehicleCreateForm.status">
            <el-option label="可租" value="available" />
            <el-option label="下线" value="offline" />
            <el-option label="维修" value="maintenance" />
          </el-select>
        </label>
        <label>车牌<el-input v-model="vehicleCreateForm.licensePlate" /></label>
        <label>VIN<el-input v-model="vehicleCreateForm.vin" /></label>
        <label>业务用途<el-select v-model="vehicleCreateForm.businessUses" multiple><el-option v-for="item in businessUses" :key="item.value" :value="item.value" :label="item.label" /></el-select></label>
        <label>来源
          <el-select v-model="vehicleCreateForm.sourceType">
            <el-option v-for="option in VEHICLE_SOURCE_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
          </el-select>
        </label>
        <label>运营证号<el-input v-model="vehicleCreateForm.operationCertificateNo" /></label>
        <label>保险状态<el-input v-model="vehicleCreateForm.insuranceStatus" /></label>
        <label>保险到期<el-date-picker v-model="vehicleCreateForm.insuranceExpireAt" type="date" value-format="YYYY-MM-DD" /></label>
        <label>年检到期<el-date-picker v-model="vehicleCreateForm.inspectionExpireAt" type="date" value-format="YYYY-MM-DD" /></label>
        <label>资产归属<el-input v-model="vehicleCreateForm.assetOwner" /></label>
        <label>车联网服务商<el-input v-model="vehicleCreateForm.telematicsProvider" placeholder="如：iot_vendor" /></label>
        <label>设备编号<el-input v-model="vehicleCreateForm.telematicsDeviceId" placeholder="请输入 IMEI / SN" /></label>
        <label>绑定状态
          <el-select v-model="vehicleCreateForm.telematicsBindingStatus">
            <el-option label="未绑定" value="unbound" />
            <el-option label="待验收" value="pending" />
            <el-option label="已绑定" value="bound" />
            <el-option label="已暂停" value="suspended" />
          </el-select>
        </label>
        <label>后台备注<el-input v-model="vehicleCreateForm.adminNotes" type="textarea" :rows="3" /></label>
        <label>入库原因<el-input v-model="vehicleCreateForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="vehicleCreateVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleVehicleCreateSubmit">保存</el-button>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { createRichImageDrag } from '../rich-image-drag'
const richImageDrag = createRichImageDrag()
import { isVehicleType } from '@/shared/vehicle-types'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElCalendar,
  ElCascader,
  ElCheckbox,
  ElCheckboxGroup,
  ElDatePicker,
  ElDrawer,
  ElEmpty,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTabPane,
  ElTabs,
  ElTag
} from 'element-plus'
import { fetchCities, fetchStores } from '@/api/store'
import { listCommissionFeeRules, saveCommissionFeeRule as saveCommissionFeeRuleApi, type CommissionFeeRule } from '@/api/commission'
import {
  createAdminVehicle,
  createAdminVehicleModel,
  createAdminVehicleLock,
  createAdminVehicleOperationRecord,
  fetchAdminVehicleInventoryCalendar,
  fetchAdminVehicleModels,
  fetchAdminVehicleDetail,
  fetchAdminVehicles,
  releaseAdminVehicleLock,
  retireAdminVehicle,
  transferAdminVehicle,
  uploadAdminVehicleAsset,
  updateAdminVehicleModel,
  updateAdminVehicleProfile,
  updateAdminVehicleStatus
} from '@/api/vehicles'
import type {
  AdminVehicleInventoryCalendarPayload,
  AdminVehicleInventoryCalendarVehicleDay,
  AdminVehicleModelRecord,
  AdminVehicleRecord,
  CityItem,
  StoreItem
} from '@/api/types'
import {
  buildAdminVehicleInventoryCalendarQuery,
  buildVehicleCreatePlan,
  buildVehicleLockBatchesFromDates,
  buildVehicleManualLockPlan,
  buildVehicleModelForm,
  buildVehicleModelPlan,
  buildVehicleOperationRecordPlan,
  buildVehicleProfileForm,
  buildVehicleProfileUpdatePlan,
  buildVehicleRetirePlan,
  buildVehicleStatusPlan,
  buildVehicleTransferPlan,
  evaluateAdminVehicleLoad,
  getVehicleSourceTypeLabel,
  getVehicleTypeLabel,
  VEHICLE_TYPE_GROUPS,
  normalizeAdminVehicleInventoryCalendarPayload,
  normalizeAdminVehicleListPayload,
  normalizeAdminVehicleStatusFilter,
  normalizeRichTextHtml,
  VEHICLE_SOURCE_TYPE_OPTIONS,
  type AdminVehicleCreateForm,
  type AdminVehicleInventoryCalendarFilterForm,
  type AdminVehicleManualLockForm,
  type AdminVehicleModelForm,
  type AdminVehicleOperationRecordForm,
  type AdminVehicleProfileForm,
  type AdminVehicleRetireForm,
  type AdminVehicleTransferForm
} from '../admin-vehicles-page-logic'

type VehicleActionTab = 'status' | 'lock' | 'record' | 'transfer' | 'retire'
type VehicleStatusValue = 'available' | 'locked' | 'in_use' | 'maintenance' | 'cleaning' | 'offline' | 'retired'

const VEHICLE_FEATURE_OPTIONS = ['独立卫浴', '驻车空调', '柴油暖风', '车载冰箱', '外置厨房', '太阳能', '倒车影像', '定速巡航']
const VEHICLE_TAG_OPTIONS = ['新上架', '高配', '亲子出游', '长途旅行', '热门车型', '可托管', '商务接待', '营地友好']
const VEHICLE_STATUS_OPTIONS: Array<{ value: VehicleStatusValue; label: string }> = [
  { value: 'available', label: '可租' },
  { value: 'locked', label: '锁定待交付' },
  { value: 'in_use', label: '订单使用中' },
  { value: 'maintenance', label: '维修维保' },
  { value: 'cleaning', label: '整备清洁' },
  { value: 'offline', label: '暂停下线' },
  { value: 'retired', label: '正式退役' }
]
const OPERATION_RECORD_STATUS_OPTIONS = [
  { value: 'pending', label: '待处理' },
  { value: 'in_progress', label: '处理中' },
  { value: 'completed', label: '已完成' },
  { value: 'cancelled', label: '已取消' }
]
const route = useRoute()
const router = useRouter()
const isModelEditorPage = computed(() => route.name === 'admin-vehicle-model-editor')
const modelLibrarySection = ref<HTMLElement | null>(null)
const vehicleLibrarySection = ref<HTMLElement | null>(null)
const activeVehicleResourceView = computed(() => getVehicleLibraryTarget())
const isModelLibraryView = computed(() => activeVehicleResourceView.value === 'models')
const isVehicleLibraryView = computed(() => activeVehicleResourceView.value === 'vehicles')
const vehicleResourcePageTitle = computed(() => isModelLibraryView.value ? '车型库' : '车辆库')

function getVehicleLibraryTarget() {
  if ((route.name === 'admin-vehicle-models' || isModelEditorPage.value) || route.query.view === 'models') {
    return 'models'
  }

  return 'vehicles'
}

async function scrollToVehicleLibraryTarget() {
  await nextTick()
  const target = getVehicleLibraryTarget() === 'models' ? modelLibrarySection.value : vehicleLibrarySection.value
  target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
}

function parseLineItems(value: string | null | undefined) {
  return (value ?? '')
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function uniqueItems(items: string[]) {
  return Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)))
}

function splitPresetAndCustomItems(value: string, presetOptions: string[]) {
  const items = uniqueItems(parseLineItems(value))
  return {
    preset: items.filter((item) => presetOptions.includes(item)),
    custom: items.filter((item) => !presetOptions.includes(item))
  }
}

function toOptionLines(preset: string[], custom: string[]) {
  return uniqueItems([...preset, ...custom]).join('\n')
}

function formatDateInputFromDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDaysForDateInput(date: Date, days: number) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

const defaultInventoryStartDate = formatDateInputFromDate(new Date())
const defaultInventoryEndDate = formatDateInputFromDate(addDaysForDateInput(new Date(), 13))

const vehicles = ref<AdminVehicleRecord[]>([])
const businessUseFilter = ref('')
const libraryStoreFilter = ref('')
const libraryModelFilter = ref('')
const businessUses = [{value:'rental',label:'租赁'},{value:'new_vehicle_sale',label:'新车销售'},{value:'used_vehicle_sale',label:'二手车销售'},{value:'consignment_sale',label:'寄售'},{value:'hosting',label:'托管'},{value:'static_hosting',label:'静态托管'}]
const vehicleModels = ref<AdminVehicleModelRecord[]>([])
const filteredVehicleModels = computed(() => vehicleModels.value.filter(item =>
  (modelStatusFilter.value === 'all' || item.status === modelStatusFilter.value) &&
  (!modelKeyword.value || `${item.name} ${item.brand} ${item.model} ${item.code}`.toLowerCase().includes(modelKeyword.value.toLowerCase()))
))
const inventoryCalendar = ref<AdminVehicleInventoryCalendarPayload>(normalizeAdminVehicleInventoryCalendarPayload({}))
const inventoryDateRange = ref<string[]>([defaultInventoryStartDate, defaultInventoryEndDate])
const inventoryStoreSelection = ref<string[]>([])
const inventoryCityId = ref('')
const inventoryStoreId = ref('')
const keyword = ref('')
const modelKeyword = ref('')
const statusFilter = ref('all')
const modelStatusFilter = ref('all')
const loading = ref(false)
const inventoryLoading = ref(false)
const errorMessage = ref('')
const activeVehicleId = ref('')
const detailVisible = ref(false)
const profileVisible = ref(false)
const operationsVisible = ref(false)
const manualLockVisible = ref(false)
const operationRecordVisible = ref(false)
const transferVisible = ref(false)
const retireVisible = ref(false)
const modelVisible = ref(false)
const vehicleCreateVisible = ref(false)
const selectedVehicle = ref<AdminVehicleRecord | null>(null)
const editingModelId = ref('')
const operationsTab = ref<VehicleActionTab>('status')
const cities = ref<CityItem[]>([])
const stores = ref<StoreItem[]>([])
const profileStoreSelection = ref<string[]>([])
const transferStoreSelection = ref<string[]>([])
const vehicleCreateStoreSelection = ref<string[]>([])
const selectedLockDate = ref('')
const lockCalendarDisplayDate = ref(new Date())
const lockEditingEnabled = ref(false)
const pendingLockDates = ref<string[]>([])
const modelCoverInput = ref<HTMLInputElement | null>(null)
const modelDescriptionEditor = ref<HTMLElement | null>(null)
const modelEditorImageInput = ref<HTMLInputElement | null>(null)
const modelEditorVideoInput = ref<HTMLInputElement | null>(null)
const modelDescriptionRange = ref<Range | null>(null)
const modelImageList = ref<string[]>([])
const modelImageDragIndex = ref<number | null>(null)
const modelFeatureSelections = ref<string[]>([])
const modelFeatureCustomItems = ref<string[]>([])
const modelFeatureDraft = ref('')
const modelTagSelections = ref<string[]>([])
const modelTagCustomItems = ref<string[]>([])
const modelTagDraft = ref('')
const profileCoverInput = ref<HTMLInputElement | null>(null)
const profileDescriptionEditor = ref<HTMLElement | null>(null)
const profileEditorImageInput = ref<HTMLInputElement | null>(null)
const profileEditorVideoInput = ref<HTMLInputElement | null>(null)
const profileDescriptionRange = ref<Range | null>(null)
const profileImageList = ref<string[]>([])
const profileImageDragIndex = ref<number | null>(null)
const profileFeatureSelections = ref<string[]>([])
const profileFeatureCustomItems = ref<string[]>([])
const profileFeatureDraft = ref('')
const profileTagSelections = ref<string[]>([])
const profileTagCustomItems = ref<string[]>([])
const profileTagDraft = ref('')
const operationAttachmentInput = ref<HTMLInputElement | null>(null)
const operationAttachmentUrls = ref<string[]>([])
const retireDescriptionEditor = ref<HTMLElement | null>(null)
const retireDescriptionRange = ref<Range | null>(null)
const retireAttachmentInput = ref<HTMLInputElement | null>(null)
const retireAttachmentUrls = ref<string[]>([])
const profileForm = ref<AdminVehicleProfileForm>(buildVehicleProfileForm(undefined))
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const commissionRuleSaving = ref(false)
const commissionRuleError = ref('')
const commissionFeeRules = ref<Array<CommissionFeeRule & { label: string }>>([])
const vehicleFeeLabels: Record<string, string> = { rental_fee: '租赁费', service_fee: '服务费', insurance_fee: '保险费', cleaning_fee: '整备清洁费', repair_fee: '维修费' }
const modelForm = ref<AdminVehicleModelForm>(buildVehicleModelForm(undefined))
const vehicleCreateForm = ref<AdminVehicleCreateForm>({
  modelCatalogId: '',
  storeId: '',
  status: 'offline',
  licensePlate: '',
  vin: '',
  sourceType: 'self_operated',
  operationCertificateNo: '',
  insuranceStatus: '',
  insuranceExpireAt: '',
  inspectionExpireAt: '',
  nextMaintenanceAt: '',
  assetOwner: '',
  adminNotes: '',
  telematicsProvider: '',
  telematicsDeviceId: '',
  telematicsBindingStatus: 'unbound',
  telematicsActivatedAt: '',
  telematicsLastEventAt: '',
  reason: ''
})
const manualLockForm = ref<AdminVehicleManualLockForm>({
  lockType: 'manual_unavailable',
  startDate: '',
  endDate: '',
  reason: ''
})
const operationRecordForm = ref<AdminVehicleOperationRecordForm>({
  recordType: 'maintenance',
  title: '',
  status: 'pending',
  occurredAt: '',
  cost: 0,
  mileage: undefined,
  handlerName: '',
  description: '',
  attachmentsText: ''
})
const transferForm = ref<AdminVehicleTransferForm>({
  toStoreId: '',
  scheduledAt: '',
  statusAfterTransfer: '',
  reason: ''
})
const retireForm = ref<AdminVehicleRetireForm>({
  retireType: 'retired',
  occurredAt: '',
  reason: '',
  description: '',
  attachmentsText: ''
})
const vehicleStatusForm = ref<{
  status: VehicleStatusValue
  reason: string
}>({
  status: 'available',
  reason: ''
})
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

const storeCascaderProps = {
  value: 'value',
  label: 'label',
  children: 'children',
  emitPath: true,
  checkStrictly: false
} as const

const storeTreeOptions = computed(() =>
  cities.value
    .map((city) => {
      const cityStores = stores.value
        .filter((store) => store.cityId === city.id)
        .map((store) => ({
          value: store.id,
          label: store.name,
          cityId: city.id,
          disabled: false
        }))

      return {
        value: city.id,
        label: city.name,
        children: cityStores
      }
    })
    .filter((city) => city.children.length > 0)
)

const transferStoreTreeOptions = computed(() =>
  storeTreeOptions.value
    .map((city) => ({
      ...city,
      children: city.children.filter((store) => store.value !== selectedVehicle.value?.storeId)
    }))
    .filter((city) => city.children.length > 0)
)

const selectedProfileStoreLabel = computed(() => {
  const store = stores.value.find((item) => item.id === profileForm.value.storeId)
  if (!store) {
    return '未选择门店'
  }

  return `${store.cityName} / ${store.name}`
})

const selectedLockDateEntries = computed(() => {
  if (!selectedLockDate.value) {
    return selectedVehicle.value?.lockCalendar ?? []
  }

  return getLockEntriesForDate(selectedLockDate.value)
})

const selectedLockDateLabels = computed(() => [...pendingLockDates.value].sort())

const vehicleRecentOrders = computed(() =>
  (selectedVehicle.value?.recentOrders ?? [])
    .map((item) => {
      const orderNo = typeof item.orderNo === 'string' ? item.orderNo.trim() : ''
      const status = typeof item.status === 'string' ? item.status.trim() : ''
      if (!orderNo || !status) {
        return null
      }

      return {
        id: typeof item.id === 'string' ? item.id.trim() : orderNo,
        orderNo,
        status,
        customerName: typeof item.customerName === 'string' ? item.customerName.trim() : '',
        pickupTime: typeof item.pickupTime === 'string' ? item.pickupTime.trim() : '',
        returnTime: typeof item.returnTime === 'string' ? item.returnTime.trim() : ''
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
)

const vehicleStatusRecommendation = computed(() => {
  const orders = vehicleRecentOrders.value
  const currentStatus = normalizeVehicleStatusValue(selectedVehicle.value?.status)

  if (orders.some((order) => order.status === 'in_use')) {
    return {
      status: 'in_use' as VehicleStatusValue,
      reason: '存在使用中订单，车辆状态应保持为订单使用中。'
    }
  }

  if (orders.some((order) => ['pending', 'paid', 'confirmed', 'ready'].includes(order.status))) {
    return {
      status: 'locked' as VehicleStatusValue,
      reason: '存在待交付订单，建议车辆保持锁定待交付。'
    }
  }

  if ((selectedVehicle.value?.summary.activeLockCount ?? 0) > 0) {
    return {
      status: 'locked' as VehicleStatusValue,
      reason: '存在未释放不可售锁定，建议车辆保持锁定。'
    }
  }

  if (['maintenance', 'cleaning', 'offline', 'retired'].includes(currentStatus)) {
    return {
      status: currentStatus,
      reason: '当前台账已处于处置态，建议沿用当前状态。'
    }
  }

  return {
    status: 'available' as VehicleStatusValue,
    reason: '暂无进行中订单或锁定，车辆可恢复为可租。'
  }
})

const vehicleStatusChanged = computed(() =>
  normalizeVehicleStatusValue(selectedVehicle.value?.status) !== vehicleStatusForm.value.status
)

function normalizeVehicleStatusValue(value: string | null | undefined): VehicleStatusValue {
  const normalized = (value ?? '').trim()
  return VEHICLE_STATUS_OPTIONS.find((item) => item.value === normalized)?.value ?? 'available'
}

function getVehicleStatusLabel(value: string | null | undefined) {
  const normalized = normalizeVehicleStatusValue(value)
  return VEHICLE_STATUS_OPTIONS.find((item) => item.value === normalized)?.label ?? '可租'
}

function getOrderStatusLabel(value: string | null | undefined) {
  const labels: Record<string, string> = {
    pending: '待支付',
    paid: '已支付',
    confirmed: '已确认',
    ready: '待取车',
    in_use: '使用中',
    completed: '已完成',
    cancelled: '已取消',
    refunded: '已退款'
  }
  const normalized = (value ?? '').trim()
  return (labels[normalized] ?? normalized) || '未知状态'
}

function syncProfileFeatureState() {
  const featureState = splitPresetAndCustomItems(profileForm.value.featuresText, VEHICLE_FEATURE_OPTIONS)
  profileFeatureSelections.value = featureState.preset
  profileFeatureCustomItems.value = featureState.custom
  const tagState = splitPresetAndCustomItems(profileForm.value.tagsText, VEHICLE_TAG_OPTIONS)
  profileTagSelections.value = tagState.preset
  profileTagCustomItems.value = tagState.custom
}

function syncModelFeatureState() {
  const featureState = splitPresetAndCustomItems(modelForm.value.featuresText, VEHICLE_FEATURE_OPTIONS)
  modelFeatureSelections.value = featureState.preset
  modelFeatureCustomItems.value = featureState.custom
  const tagState = splitPresetAndCustomItems(modelForm.value.tagsText, VEHICLE_TAG_OPTIONS)
  modelTagSelections.value = tagState.preset
  modelTagCustomItems.value = tagState.custom
}

function syncProfileFeatureText() {
  profileForm.value.featuresText = toOptionLines(profileFeatureSelections.value, profileFeatureCustomItems.value)
}

function syncProfileTagText() {
  profileForm.value.tagsText = toOptionLines(profileTagSelections.value, profileTagCustomItems.value)
}

function syncModelFeatureText() {
  modelForm.value.featuresText = toOptionLines(modelFeatureSelections.value, modelFeatureCustomItems.value)
}

function syncModelTagText() {
  modelForm.value.tagsText = toOptionLines(modelTagSelections.value, modelTagCustomItems.value)
}

function addDraftItem(target: { draft: typeof profileFeatureDraft; items: typeof profileFeatureCustomItems; sync: () => void }) {
  const value = target.draft.value.trim()
  if (!value) {
    return
  }

  target.items.value = uniqueItems([...target.items.value, value])
  target.draft.value = ''
  target.sync()
}

function removeCustomItem(items: { value: string[] }, value: string, onSync: () => void) {
  items.value = items.value.filter((item) => item !== value)
  onSync()
}

function addProfileFeature() {
  addDraftItem({ draft: profileFeatureDraft, items: profileFeatureCustomItems, sync: syncProfileFeatureText })
}

function addProfileTag() {
  addDraftItem({ draft: profileTagDraft, items: profileTagCustomItems, sync: syncProfileTagText })
}

function addModelFeature() {
  addDraftItem({ draft: modelFeatureDraft, items: modelFeatureCustomItems, sync: syncModelFeatureText })
}

function addModelTag() {
  addDraftItem({ draft: modelTagDraft, items: modelTagCustomItems, sync: syncModelTagText })
}

function removeProfileFeature(value: string) {
  removeCustomItem(profileFeatureCustomItems, value, syncProfileFeatureText)
}

function removeProfileTag(value: string) {
  removeCustomItem(profileTagCustomItems, value, syncProfileTagText)
}

function removeModelFeature(value: string) {
  removeCustomItem(modelFeatureCustomItems, value, syncModelFeatureText)
}

function removeModelTag(value: string) {
  removeCustomItem(modelTagCustomItems, value, syncModelTagText)
}

function resetLockEditor() {
  lockEditingEnabled.value = false
  pendingLockDates.value = []
  manualLockForm.value = {
    lockType: 'manual_unavailable',
    startDate: '',
    endDate: '',
    reason: ''
  }
}

function resetOperationRecordEditor() {
  operationRecordForm.value = {
    recordType: 'maintenance',
    title: '',
    status: 'pending',
    occurredAt: '',
    cost: 0,
    mileage: undefined,
    handlerName: '',
    description: '',
    attachmentsText: ''
  }
  operationAttachmentUrls.value = []
}

function buildRetireArchiveTemplate(vehicle: AdminVehicleRecord | null, form = retireForm.value) {
  return [
    '<p><strong>车辆退役/下线归档单</strong></p>',
    `<p>车辆：${vehicle?.name || ''}</p>`,
    `<p>门店：${vehicle?.store?.cityName || ''} / ${vehicle?.store?.name || ''}</p>`,
    `<p>处理类型：${form.retireType === 'offline' ? '下线' : '退役'}</p>`,
    `<p>发生时间：${form.occurredAt || ''}</p>`,
    `<p>处理原因：${form.reason || ''}</p>`,
    '<p>处置说明：</p>',
    '<ul><li>资产现状：</li><li>后续安排：</li><li>打印留档：</li></ul>'
  ].join('')
}

function resetRetireEditor(vehicle: AdminVehicleRecord | null) {
  retireForm.value = {
    retireType: 'retired',
    occurredAt: '',
    reason: '',
    description: buildRetireArchiveTemplate(vehicle),
    attachmentsText: ''
  }
  retireAttachmentUrls.value = []
}

function syncRetireDescriptionEditor() {
  if (!retireDescriptionEditor.value) {
    return
  }

  if (retireDescriptionEditor.value.innerHTML !== retireForm.value.description) {
    retireDescriptionEditor.value.innerHTML = retireForm.value.description || '<p><br></p>'
  }
}

function syncRetireDescription() {
  if (!retireDescriptionEditor.value) {
    return
  }

  retireForm.value.description = normalizeRichTextHtml(retireDescriptionEditor.value.innerHTML)
}

function saveRetireDescriptionSelection() {
  if (!retireDescriptionEditor.value) {
    return
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }

  const range = selection.getRangeAt(0)
  if (!retireDescriptionEditor.value.contains(range.commonAncestorContainer)) {
    return
  }

  retireDescriptionRange.value = range.cloneRange()
}

function restoreRetireDescriptionSelection() {
  if (!retireDescriptionEditor.value) {
    return
  }

  retireDescriptionEditor.value.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }

  selection.removeAllRanges()
  if (retireDescriptionRange.value) {
    selection.addRange(retireDescriptionRange.value)
    return
  }

  const range = document.createRange()
  range.selectNodeContents(retireDescriptionEditor.value)
  range.collapse(false)
  selection.addRange(range)
  retireDescriptionRange.value = range.cloneRange()
}

function applyRetireRichText(command: string) {
  restoreRetireDescriptionSelection()
  document.execCommand(command, false)
  saveRetireDescriptionSelection()
  syncRetireDescription()
}

function clearRetireDescription() {
  retireForm.value.description = buildRetireArchiveTemplate(selectedVehicle.value)
  retireDescriptionRange.value = null
  if (retireDescriptionEditor.value) {
    retireDescriptionEditor.value.innerHTML = retireForm.value.description
  }
}

function downloadRetireTemplate() {
  syncRetireDescription()
  if (!selectedVehicle.value) {
    return
  }

  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>车辆处置归档单</title><style>body{font-family:Arial,\"Microsoft YaHei\",sans-serif;padding:32px;line-height:1.8;color:#18222f;}h1{font-size:22px;margin:0 0 16px;}p,li{font-size:14px;} .meta{margin-bottom:20px;color:#44556b;}</style></head><body><h1>车辆退役/下线归档单</h1><div class="meta"><p>车辆：${selectedVehicle.value.name}</p><p>门店：${selectedVehicle.value.store.cityName || ''} / ${selectedVehicle.value.store.name}</p><p>处理类型：${retireForm.value.retireType === 'offline' ? '下线' : '退役'}</p><p>处理原因：${retireForm.value.reason || '待补充'}</p><p>发生时间：${retireForm.value.occurredAt || '待补充'}</p></div>${retireForm.value.description || buildRetireArchiveTemplate(selectedVehicle.value)}</body></html>`
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${selectedVehicle.value.id}-retire-archive.html`
  anchor.click()
  URL.revokeObjectURL(url)
}

function buildStoreSelection(storeId: string) {
  const store = stores.value.find((item) => item.id === storeId)
  return store ? [store.cityId, store.id] : []
}

function normalizeImageList(value: string) {
  return value
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function formatDateTime(value: string | null | undefined) {
  if (!value) {
    return '--'
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatDateLabel(value: string | null | undefined) {
  if (!value) {
    return '--'
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short'
  })
}

function formatTimeRange(start: string | null | undefined, end: string | null | undefined) {
  const startDate = start ? new Date(start) : null
  const endDate = end ? new Date(end) : null

  if (!startDate || !endDate || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return '--'
  }

  return `${startDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} - ${endDate.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
}

function getInventoryDay(row: { days?: AdminVehicleInventoryCalendarVehicleDay[] }, date: string) {
  return row.days?.find((day) => day.date === date)
}

function getInventoryDayStatusLabel(status: string | undefined) {
  const labels: Record<string, string> = {
    available: '可出租',
    occupied: '订单占用',
    in_transit: '调拨在途',
    maintenance: '维修整备',
    locked: '运营锁定',
    offline: '不可用',
    in_use: '使用中'
  }

  return labels[status || ''] ?? '未知'
}

function getInventoryDayTagType(status: string | undefined) {
  if (status === 'available') {
    return 'success'
  }

  if (status === 'occupied' || status === 'in_use' || status === 'in_transit') {
    return 'warning'
  }

  if (status === 'maintenance') {
    return 'danger'
  }

  if (status === 'locked') {
    return 'info'
  }

  return undefined
}

function getVehicleUtilizationTagType(rate: number) {
  if (rate >= 50) {
    return 'warning'
  }

  if (rate > 0) {
    return 'info'
  }

  return 'success'
}

function getTransferFlowStatusTagType(status: string | undefined) {
  if (status === 'extended_in_transit' || status === 'missing_schedule') {
    return 'warning'
  }

  if (status === 'early_completed') {
    return 'success'
  }

  return 'info'
}

function getStatusAfterTransferLabel(status: string) {
  const labels: Record<string, string> = {
    available: '可租',
    locked: '锁定',
    maintenance: '维修',
    offline: '下线',
    in_use: '使用中',
    cleaning: '清洁',
    not_specified: '未指定'
  }

  return labels[status] ?? status
}

function formatStatusCountRecord(value: Record<string, number>) {
  const entries = Object.entries(value)
    .filter(([, count]) => count > 0)
    .sort(([left], [right]) => left.localeCompare(right, 'zh-CN'))

  if (entries.length === 0) {
    return '-'
  }

  return entries
    .map(([status, count]) => `${getStatusAfterTransferLabel(status)} ${count}`)
    .join('、')
}

function getVehicleRiskAlertType(level: string | undefined) {
  if (level === 'warning') {
    return 'warning'
  }

  return 'info'
}

function getInventoryDayHint(day: AdminVehicleInventoryCalendarVehicleDay | undefined) {
  if (!day) {
    return ''
  }

  if (day.orderNos.length > 0) {
    return day.orderNos.join(' / ')
  }

  if (day.transferRouteLabels.length > 0) {
    return day.reasons[0] || day.transferRouteLabels.join(' / ')
  }

  if (day.lockTypes.length > 0) {
    return day.reasons[0] || day.lockTypes.join(' / ')
  }

  return day.source === 'vehicle' ? '' : day.source
}

function getLockTypeLabel(lockType: string) {
  const labels: Record<string, string> = {
    manual_unavailable: '手动不可售',
    maintenance: '维修预留',
    reserved: '运营预留',
    customer_order: '订单占用'
  }

  return labels[lockType] ?? lockType
}

function getLockTagType(lockType: string) {
  if (lockType === 'maintenance') {
    return 'warning'
  }
  if (lockType === 'reserved') {
    return 'info'
  }
  if (lockType === 'customer_order') {
    return 'success'
  }

  return 'danger'
}

function getLockEntriesForDate(date: string) {
  return (selectedVehicle.value?.lockCalendar ?? []).filter((row) => {
    const start = row.startDate ? new Date(row.startDate) : null
    const end = row.endDate ? new Date(row.endDate) : null
    const current = new Date(`${date}T12:00:00`)

    if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || Number.isNaN(current.getTime())) {
      return false
    }

    return current >= start && current <= end
  })
}

function selectLockDate(date: string) {
  selectedLockDate.value = date
  const display = new Date(`${date}T12:00:00`)
  if (!Number.isNaN(display.getTime())) {
    lockCalendarDisplayDate.value = display
  }
}

function togglePendingLockDate(date: string) {
  if (pendingLockDates.value.includes(date)) {
    pendingLockDates.value = pendingLockDates.value.filter((item) => item !== date)
    return
  }

  pendingLockDates.value = uniqueItems([...pendingLockDates.value, date]).sort()
}

function handleLockCalendarClick(date: string) {
  selectLockDate(date)
  if (lockEditingEnabled.value) {
    togglePendingLockDate(date)
  }
}

function syncSelectedVehicleViews(vehicle: AdminVehicleRecord) {
  const entries = vehicle.lockCalendar ?? []
  if (entries.length > 0) {
    const firstDate = entries[0]?.startDate?.slice(0, 10) ?? ''
    selectedLockDate.value = firstDate
    if (firstDate) {
      const display = new Date(`${firstDate}T12:00:00`)
      if (!Number.isNaN(display.getTime())) {
        lockCalendarDisplayDate.value = display
      }
    }
  } else {
    selectedLockDate.value = ''
    lockCalendarDisplayDate.value = new Date()
  }
  pendingLockDates.value = []
}

function handleProfileStoreChange(value: unknown) {
  const path = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  profileForm.value.storeId = path[path.length - 1] ?? ''
}

function handleTransferStoreChange(value: unknown) {
  const path = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  transferForm.value.toStoreId = path[path.length - 1] ?? ''
}

function handleVehicleCreateStoreChange(value: unknown) {
  const path = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  vehicleCreateForm.value.storeId = path[path.length - 1] ?? ''
}

function handleInventoryStoreChange(value: unknown) {
  const path = Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  inventoryCityId.value = path[0] ?? ''
  inventoryStoreId.value = path[path.length - 1] ?? ''
}

async function loadVehicles() {
  if (evaluateAdminVehicleLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminVehicles({
      storeId: libraryStoreFilter.value || undefined,
      modelCatalogId: libraryModelFilter.value || undefined,
      businessUse: businessUseFilter.value || undefined,
      keyword: keyword.value,
      status: normalizeAdminVehicleStatusFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminVehicleListPayload(payload, pagination.value)
    vehicles.value = normalized.vehicles
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆台账加载失败'
  } finally {
    loading.value = false
  }
}

async function loadInventoryCalendar() {
  if (inventoryLoading.value) {
    return
  }

  const [startDate = '', endDate = ''] = inventoryDateRange.value
  const plan = buildAdminVehicleInventoryCalendarQuery({
    startDate,
    endDate,
    cityId: inventoryCityId.value,
    storeId: inventoryStoreId.value
  } satisfies AdminVehicleInventoryCalendarFilterForm)

  if (plan.status !== 'ready') {
    errorMessage.value = plan.message
    return
  }

  inventoryLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminVehicleInventoryCalendar(plan.query)
    inventoryCalendar.value = normalizeAdminVehicleInventoryCalendarPayload(payload)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '库存日历加载失败'
  } finally {
    inventoryLoading.value = false
  }
}

async function loadVehicleModels() {
  try {
    const models: AdminVehicleModelRecord[] = []
    let page = 1
    while (true) {
      const payload = await fetchAdminVehicleModels({ page, pageSize: 50 })
      models.push(...payload.models)
      if (!payload.models.length || page * 50 >= payload.pagination.total) break
      page += 1
    }
    vehicleModels.value = models

  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车型库加载失败'
  }
}

async function loadStoreOptions() {
  try {
    const [cityItems, storeItems] = await Promise.all([fetchCities(), fetchStores()])
    cities.value = cityItems
    stores.value = storeItems
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店选项加载失败'
  }
}

async function refreshSelectedVehicle() {
  if (!selectedVehicle.value?.id) {
    return
  }

  const detail = await fetchAdminVehicleDetail(selectedVehicle.value.id)
  selectedVehicle.value = detail
  syncSelectedVehicleViews(detail)
}

async function loadDetail(vehicle: AdminVehicleRecord) {
  try {
    const detail = await fetchAdminVehicleDetail(vehicle.id)
    selectedVehicle.value = detail
    syncSelectedVehicleViews(detail)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆详情加载失败'
  }
}

function openProfile(vehicle: AdminVehicleRecord) {
  selectedVehicle.value = vehicle
  profileForm.value = buildVehicleProfileForm(vehicle)
  profileImageList.value = normalizeImageList(profileForm.value.imagesText)
  syncProfileFeatureState()
  profileStoreSelection.value = buildStoreSelection(profileForm.value.storeId)
  commissionRuleError.value = ''
  commissionFeeRules.value = commissionEnabled ? Object.entries(vehicleFeeLabels).map(([feeType, label]) => ({ id: '', resourceType: 'vehicle', resourceId: vehicle.id, feeType, excludeFromCommission: false, version: 0, status: 'active', label })) : []
  profileVisible.value = true
  if (commissionEnabled) void loadVehicleCommissionFeeRules(vehicle.id)
  void nextTick(() => syncProfileDescriptionEditor())
}

async function loadVehicleCommissionFeeRules(vehicleId: string) {
  try {
    const savedRules = await listCommissionFeeRules('vehicle', vehicleId)
    commissionFeeRules.value = commissionFeeRules.value.map(rule => ({ ...rule, ...(savedRules.find(item => item.feeType === rule.feeType) ?? {}) }))
  } catch (error) {
    commissionRuleError.value = error instanceof Error ? error.message : '分润收费项规则加载失败'
  }
}

async function saveVehicleCommissionFeeRule(rule: CommissionFeeRule & { label: string }) {
  if (!selectedVehicle.value || commissionRuleSaving.value) return
  commissionRuleSaving.value = true
  commissionRuleError.value = ''
  try {
    const saved = await saveCommissionFeeRuleApi({ resourceType: 'vehicle', resourceId: selectedVehicle.value.id, feeType: rule.feeType, excludeFromCommission: rule.excludeFromCommission, ...(rule.version ? { expectedVersion: rule.version } : {}) })
    Object.assign(rule, saved)
  } catch (error) {
    commissionRuleError.value = error instanceof Error ? error.message : '分润收费项规则保存失败'
  } finally {
    commissionRuleSaving.value = false
  }
}

function syncVehicleStatusForm(vehicle: AdminVehicleRecord) {
  const recommended = vehicleStatusRecommendation.value
  vehicleStatusForm.value = {
    status: normalizeVehicleStatusValue(vehicle.status || recommended.status),
    reason: ''
  }
}

async function openOperations(vehicle: AdminVehicleRecord, tab: VehicleActionTab = 'status') {
  try {
    const detail = await fetchAdminVehicleDetail(vehicle.id)
    selectedVehicle.value = detail
    syncSelectedVehicleViews(detail)
    syncVehicleStatusForm(detail)
    resetLockEditor()
    resetOperationRecordEditor()
    transferForm.value = {
      toStoreId: '',
      scheduledAt: '',
      statusAfterTransfer: '',
      reason: ''
    }
    transferStoreSelection.value = []
    resetRetireEditor(detail)
    operationsTab.value = tab
    operationsVisible.value = true
    await nextTick()
    syncRetireDescriptionEditor()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆运营处置加载失败'
  }
}

function openManualLock(vehicle: AdminVehicleRecord) {
  void openOperations(vehicle, 'lock')
}

function openOperationRecord(vehicle: AdminVehicleRecord) {
  void openOperations(vehicle, 'record')
}

function openTransfer(vehicle: AdminVehicleRecord) {
  void openOperations(vehicle, 'transfer')
}

function openRetire(vehicle: AdminVehicleRecord) {
  void openOperations(vehicle, 'retire')
}

function openModelEditor(model?: AdminVehicleModelRecord) {
  void router.push({ name: 'admin-vehicle-model-editor', params: { modelId: model?.id ?? 'new' } })
}
function closeModelEditor() { void router.push('/vehicle-models') }
async function initializeModelEditor() {
  if (!isModelEditorPage.value) { modelVisible.value = false; return }
  await loadVehicleModels()
  const id = String(route.params.modelId)
  const model = id === 'new' ? undefined : vehicleModels.value.find(item => item.id === id)
  if (id !== 'new' && !model) { errorMessage.value = '车型不存在或无权访问'; modelVisible.value = false; return }

  editingModelId.value = model?.id ?? ''
  modelForm.value = buildVehicleModelForm(model)
  modelImageList.value = [...(model?.images ?? [])]
  syncModelFeatureState()
  modelVisible.value = true
  void nextTick(() => syncModelDescriptionEditor())
}

function openVehicleCreate() {
  vehicleCreateForm.value = {
    modelCatalogId: '',
    storeId: '',
    status: 'offline',
    licensePlate: '',
    vin: '',
    businessUses: ['rental'],
    sourceType: 'self_operated',
    operationCertificateNo: '',
    insuranceStatus: '',
    insuranceExpireAt: '',
    inspectionExpireAt: '',
    nextMaintenanceAt: '',
    assetOwner: '',
    adminNotes: '',
    telematicsProvider: '',
    telematicsDeviceId: '',
    telematicsBindingStatus: 'unbound',
    telematicsActivatedAt: '',
    telematicsLastEventAt: '',
    reason: ''
  }
  vehicleCreateStoreSelection.value = []
  vehicleCreateVisible.value = true
}

async function handleProfileSubmit() {
  syncProfileDescription()
  syncProfileFeatureText()
  syncProfileTagText()
  profileForm.value.imagesText = profileImageList.value.join('\n')
  const plan = buildVehicleProfileUpdatePlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: profileForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆资料表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    selectedVehicle.value = await updateAdminVehicleProfile({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('车辆资料已更新')
    profileVisible.value = false
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆资料更新失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleModelSubmit() {
  syncModelDescription()
  syncModelFeatureText()
  syncModelTagText()
  modelForm.value.imagesText = modelImageList.value.join('\n')
  const plan = buildVehicleModelPlan({
    activeVehicleId: activeVehicleId.value,
    modelId: editingModelId.value,
    form: modelForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车型模板表单未完成')
    return
  }

  activeVehicleId.value = plan.modelId || 'vehicle-model'
  try {
    if (plan.modelId) {
      await updateAdminVehicleModel({ modelId: plan.modelId, ...plan.payload })
    } else {
      await createAdminVehicleModel(plan.payload)
    }
    ElMessage.success('车型模板已保存')
    await loadVehicleModels()
    closeModelEditor()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车型模板保存失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleVehicleCreateSubmit() {
  const plan = buildVehicleCreatePlan({
    activeVehicleId: activeVehicleId.value,
    form: vehicleCreateForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆入库表单未完成')
    return
  }

  activeVehicleId.value = 'vehicle-create'
  try {
    await createAdminVehicle(plan.payload)
    ElMessage.success('车辆已入库')
    vehicleCreateVisible.value = false
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆入库失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleCalendarLockSubmit() {
  if (!selectedVehicle.value?.id) {
    ElMessage.warning('请先选择车辆')
    return
  }

  if (!manualLockForm.value.reason.trim() || pendingLockDates.value.length === 0) {
    ElMessage.warning('请选择不可售日期并填写原因')
    return
  }

  const batches = buildVehicleLockBatchesFromDates(pendingLockDates.value)
  if (batches.length === 0) {
    ElMessage.warning('所选日期无效，请重新选择')
    return
  }

  let createdCount = 0
  activeVehicleId.value = selectedVehicle.value.id
  try {
    for (const batch of batches) {
      const plan = buildVehicleManualLockPlan({
        activeVehicleId: '',
        vehicleId: selectedVehicle.value.id,
        form: {
          lockType: manualLockForm.value.lockType,
          startDate: batch.startDate,
          endDate: batch.endDate,
          reason: manualLockForm.value.reason
        }
      })

      if (plan.status !== 'ready') {
        throw new Error('不可售日期批次生成失败')
      }

      await createAdminVehicleLock({ vehicleId: plan.vehicleId, ...plan.payload })
      createdCount += 1
    }

    ElMessage.success(`已写入 ${createdCount} 组不可售安排`)
    resetLockEditor()
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error
      ? createdCount > 0
        ? `${error.message}，已保存部分日期，请刷新核对`
        : error.message
      : '不可售日期保存失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleVehicleStatusSubmit() {
  const plan = buildVehicleStatusPlan({
    activeVehicleId: activeVehicleId.value,
    vehicle: selectedVehicle.value ?? undefined,
    status: vehicleStatusForm.value.status,
    reason: vehicleStatusForm.value.reason
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('状态调整需要选择目标状态并填写原因')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await updateAdminVehicleStatus({
      vehicleId: plan.vehicleId,
      status: plan.nextStatus,
      reason: plan.reason
    })
    ElMessage.success('车辆状态已更新')
    await refreshSelectedVehicle()
    if (selectedVehicle.value) {
      syncVehicleStatusForm(selectedVehicle.value)
    }
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆状态更新失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleManualLockSubmit() {
  const plan = buildVehicleManualLockPlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: manualLockForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('不可售锁定表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await createAdminVehicleLock({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('不可售锁定已创建')
    manualLockVisible.value = false
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '不可售锁定创建失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleOperationRecordSubmit() {
  operationRecordForm.value.attachmentsText = operationAttachmentUrls.value.join('\n')
  const plan = buildVehicleOperationRecordPlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: operationRecordForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('运营记录表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await createAdminVehicleOperationRecord({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('运营记录已创建')
    resetOperationRecordEditor()
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '运营记录创建失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleTransferSubmit() {
  const plan = buildVehicleTransferPlan({
    activeVehicleId: activeVehicleId.value,
    vehicle: selectedVehicle.value ?? undefined,
    form: transferForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆调拨表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await transferAdminVehicle({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('车辆调拨已记录')
    transferForm.value = {
      toStoreId: '',
      scheduledAt: '',
      statusAfterTransfer: '',
      reason: ''
    }
    transferStoreSelection.value = []
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆调拨失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleRetireSubmit() {
  syncRetireDescription()
  retireForm.value.attachmentsText = retireAttachmentUrls.value.join('\n')
  const plan = buildVehicleRetirePlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: retireForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆退役表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await retireAdminVehicle({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('车辆退役状态已更新')
    await refreshSelectedVehicle()
    resetRetireEditor(selectedVehicle.value)
    await nextTick()
    syncRetireDescriptionEditor()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆退役失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleReleaseLock(lockId: string) {
  if (!selectedVehicle.value?.id || activeVehicleId.value) {
    return
  }

  activeVehicleId.value = selectedVehicle.value.id
  try {
    await releaseAdminVehicleLock({
      vehicleId: selectedVehicle.value.id,
      lockId,
      reason: 'PC 管理端手动释放'
    })
    ElMessage.success('不可售锁定已释放')
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '不可售锁定释放失败'
  } finally {
    activeVehicleId.value = ''
  }
}

function syncModelDescriptionEditor() {
  if (!modelDescriptionEditor.value) {
    return
  }

  if (modelDescriptionEditor.value.innerHTML !== modelForm.value.description) {
    modelDescriptionEditor.value.innerHTML = modelForm.value.description || '<p><br></p>'
  }
}

function syncModelDescription() {
  if (!modelDescriptionEditor.value) {
    return
  }

  modelForm.value.description = normalizeRichTextHtml(modelDescriptionEditor.value.innerHTML)
}

function saveModelDescriptionSelection() {
  if (!modelDescriptionEditor.value) {
    return
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }

  const range = selection.getRangeAt(0)
  if (!modelDescriptionEditor.value.contains(range.commonAncestorContainer)) {
    return
  }

  modelDescriptionRange.value = range.cloneRange()
}

function restoreModelDescriptionSelection() {
  if (!modelDescriptionEditor.value) {
    return
  }

  modelDescriptionEditor.value.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }

  selection.removeAllRanges()
  if (modelDescriptionRange.value) {
    selection.addRange(modelDescriptionRange.value)
    return
  }

  const range = document.createRange()
  range.selectNodeContents(modelDescriptionEditor.value)
  range.collapse(false)
  selection.addRange(range)
  modelDescriptionRange.value = range.cloneRange()
}

function applyRichText(command: string) {
  restoreModelDescriptionSelection()
  document.execCommand(command, false)
  saveModelDescriptionSelection()
  syncModelDescription()
}

function insertHtmlAtCursor(options: {
  editor: HTMLElement | null
  rangeRef: typeof modelDescriptionRange
  html: string
  onSync: () => void
}) {
  const { editor, rangeRef, html, onSync } = options
  if (!editor) {
    return
  }

  editor.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }

  selection.removeAllRanges()
  if (rangeRef.value) {
    selection.addRange(rangeRef.value)
  } else {
    const initialRange = document.createRange()
    initialRange.selectNodeContents(editor)
    initialRange.collapse(false)
    selection.addRange(initialRange)
    rangeRef.value = initialRange.cloneRange()
  }

  if (selection.rangeCount === 0) {
    editor.insertAdjacentHTML('beforeend', html)
    onSync()
    return
  }

  const range = selection.getRangeAt(0)
  range.deleteContents()
  const fragment = range.createContextualFragment(html)
  const lastNode = fragment.lastChild
  range.insertNode(fragment)

  if (lastNode) {
    const nextRange = document.createRange()
    nextRange.setStartAfter(lastNode)
    nextRange.collapse(true)
    selection.removeAllRanges()
    selection.addRange(nextRange)
    rangeRef.value = nextRange.cloneRange()
  }

  onSync()
}

function clearModelDescription() {
  modelForm.value.description = ''
  modelDescriptionRange.value = null
  if (modelDescriptionEditor.value) {
    modelDescriptionEditor.value.innerHTML = '<p><br></p>'
  }
}

async function uploadModelAsset(file: File) {
  const uploaded = await uploadAdminVehicleAsset(file)
  return uploaded.url
}

async function handleModelCoverUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }

  try {
    modelForm.value.image = await uploadModelAsset(file)
    ElMessage.success('封面图已上传')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '封面图上传失败'
  }
}

function replaceModelImage() {
  modelCoverInput.value?.click()
}

async function handleModelImagesUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) {
    return
  }

  try {
    const uploaded = await Promise.all(files.map((file) => uploadModelAsset(file)))
    modelImageList.value = [...modelImageList.value, ...uploaded]
    modelForm.value.imagesText = modelImageList.value.join('\n')
    ElMessage.success('车型图片已上传')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车型图片上传失败'
  }
}

function setModelCover(image: string) {
  modelForm.value.image = image
}

function removeModelImage(index: number) {
  modelImageList.value.splice(index, 1)
  modelForm.value.imagesText = modelImageList.value.join('\n')
}

function startModelImageDrag(index: number) { modelImageDragIndex.value = index }
function dropModelImage(index: number) {
  const from = modelImageDragIndex.value
  modelImageDragIndex.value = null
  if (from === null || from === index) return
  const [image] = modelImageList.value.splice(from, 1)
  modelImageList.value.splice(index, 0, image)
  modelForm.value.imagesText = modelImageList.value.join('\n')
}

async function handleModelEditorUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  const isVideo = input.accept.includes('video')
  input.value = ''

  if (files.length === 0) {
    return
  }

  try {
    for (const file of files) {
    const url = await uploadModelAsset(file)
    insertHtmlAtCursor({
      editor: modelDescriptionEditor.value,
      rangeRef: modelDescriptionRange,
      html: isVideo
        ? `<p><video controls src="${url}"></video></p>`
        : `<p><img src="${url}" alt="" /></p>`,
      onSync: syncModelDescription
    })
    }
    ElMessage.success(`已插入 ${files.length} 个${isVideo ? '视频' : '图片'}`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '素材上传失败'
  }
}

function triggerModelEditorUpload(kind: 'image' | 'video') {
  saveModelDescriptionSelection()
  if (kind === 'image') {
    modelEditorImageInput.value?.click()
    return
  }

  modelEditorVideoInput.value?.click()
}

function syncProfileDescriptionEditor() {
  if (!profileDescriptionEditor.value) {
    return
  }

  if (profileDescriptionEditor.value.innerHTML !== profileForm.value.description) {
    profileDescriptionEditor.value.innerHTML = profileForm.value.description || '<p><br></p>'
  }
}

function syncProfileDescription() {
  if (!profileDescriptionEditor.value) {
    return
  }

  profileForm.value.description = normalizeRichTextHtml(profileDescriptionEditor.value.innerHTML)
}

function saveProfileDescriptionSelection() {
  if (!profileDescriptionEditor.value) {
    return
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }

  const range = selection.getRangeAt(0)
  if (!profileDescriptionEditor.value.contains(range.commonAncestorContainer)) {
    return
  }

  profileDescriptionRange.value = range.cloneRange()
}

function restoreProfileDescriptionSelection() {
  if (!profileDescriptionEditor.value) {
    return
  }

  profileDescriptionEditor.value.focus()
  const selection = window.getSelection()
  if (!selection) {
    return
  }

  selection.removeAllRanges()
  if (profileDescriptionRange.value) {
    selection.addRange(profileDescriptionRange.value)
    return
  }

  const range = document.createRange()
  range.selectNodeContents(profileDescriptionEditor.value)
  range.collapse(false)
  selection.addRange(range)
  profileDescriptionRange.value = range.cloneRange()
}

function applyProfileRichText(command: string) {
  restoreProfileDescriptionSelection()
  document.execCommand(command, false)
  saveProfileDescriptionSelection()
  syncProfileDescription()
}

function clearProfileDescription() {
  profileForm.value.description = ''
  profileDescriptionRange.value = null
  if (profileDescriptionEditor.value) {
    profileDescriptionEditor.value.innerHTML = '<p><br></p>'
  }
}

async function handleProfileCoverUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }

  try {
    profileForm.value.image = await uploadModelAsset(file)
    ElMessage.success('车辆封面图已上传')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆封面图上传失败'
  }
}

function replaceProfileImage() {
  profileCoverInput.value?.click()
}

function clearProfileCover() {
  profileForm.value.image = ''
}

async function handleProfileImagesUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) {
    return
  }

  try {
    const uploaded = await Promise.all(files.map((file) => uploadModelAsset(file)))
    profileImageList.value = [...profileImageList.value, ...uploaded]
    profileForm.value.imagesText = profileImageList.value.join('\n')
    ElMessage.success('车辆图片已上传')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆图片上传失败'
  }
}

function setProfileCover(image: string) {
  profileForm.value.image = image
}

function removeProfileImage(index: number) {
  profileImageList.value.splice(index, 1)
  profileForm.value.imagesText = profileImageList.value.join('\n')
}

function startProfileImageDrag(index: number) { profileImageDragIndex.value = index }
function dropProfileImage(index: number) {
  const from = profileImageDragIndex.value
  profileImageDragIndex.value = null
  if (from === null || from === index) return
  const [image] = profileImageList.value.splice(from, 1)
  profileImageList.value.splice(index, 0, image)
  profileForm.value.imagesText = profileImageList.value.join('\n')
}

async function handleProfileEditorUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  const isVideo = input.accept.includes('video')
  input.value = ''

  if (files.length === 0) {
    return
  }

  try {
    for (const file of files) {
    const url = await uploadModelAsset(file)
    insertHtmlAtCursor({
      editor: profileDescriptionEditor.value,
      rangeRef: profileDescriptionRange,
      html: isVideo
        ? `<p><video controls src="${url}"></video></p>`
        : `<p><img src="${url}" alt="" /></p>`,
      onSync: syncProfileDescription
    })
    }
    ElMessage.success(`已插入 ${files.length} 个${isVideo ? '视频' : '图片'}`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '素材上传失败'
  }
}

function triggerProfileEditorUpload(kind: 'image' | 'video') {
  saveProfileDescriptionSelection()
  if (kind === 'image') {
    profileEditorImageInput.value?.click()
    return
  }

  profileEditorVideoInput.value?.click()
}

function openUploadedAsset(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}

function triggerOperationAttachmentUpload() {
  operationAttachmentInput.value?.click()
}

async function handleOperationAttachmentUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) {
    return
  }

  try {
    const uploaded = await Promise.all(files.map((file) => uploadModelAsset(file)))
    operationAttachmentUrls.value = uniqueItems([...operationAttachmentUrls.value, ...uploaded])
    operationRecordForm.value.attachmentsText = operationAttachmentUrls.value.join('\n')
    ElMessage.success('运营附件已上传')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '运营附件上传失败'
  }
}

function removeOperationAttachment(url: string) {
  operationAttachmentUrls.value = operationAttachmentUrls.value.filter((item) => item !== url)
  operationRecordForm.value.attachmentsText = operationAttachmentUrls.value.join('\n')
}

function triggerRetireAttachmentUpload() {
  retireAttachmentInput.value?.click()
}

async function handleRetireAttachmentUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) {
    return
  }

  try {
    const uploaded = await Promise.all(files.map((file) => uploadModelAsset(file)))
    retireAttachmentUrls.value = uniqueItems([...retireAttachmentUrls.value, ...uploaded])
    retireForm.value.attachmentsText = retireAttachmentUrls.value.join('\n')
    ElMessage.success('归档附件已上传')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '归档附件上传失败'
  }
}

function removeRetireAttachment(url: string) {
  retireAttachmentUrls.value = retireAttachmentUrls.value.filter((item) => item !== url)
  retireForm.value.attachmentsText = retireAttachmentUrls.value.join('\n')
}

watch(modelVisible, (visible) => {
  if (!visible) {
    modelDescriptionRange.value = null
    return
  }

  void nextTick(() => syncModelDescriptionEditor())
})

watch(profileVisible, (visible) => {
  if (!visible) {
    profileDescriptionRange.value = null
    return
  }

  void nextTick(() => syncProfileDescriptionEditor())
})

watch(operationsVisible, (visible) => {
  if (!visible) {
    retireDescriptionRange.value = null
    lockEditingEnabled.value = false
    pendingLockDates.value = []
    return
  }

  void nextTick(() => syncRetireDescriptionEditor())
})

watch(operationsTab, (tab) => {
  if (tab === 'retire') {
    void nextTick(() => syncRetireDescriptionEditor())
  }
})

watch(stores, () => {
  profileStoreSelection.value = buildStoreSelection(profileForm.value.storeId)
  vehicleCreateStoreSelection.value = buildStoreSelection(vehicleCreateForm.value.storeId)
  transferStoreSelection.value = transferForm.value.toStoreId ? buildStoreSelection(transferForm.value.toStoreId) : []
  inventoryStoreSelection.value = inventoryStoreId.value ? buildStoreSelection(inventoryStoreId.value) : []
})

watch(() => route.params.modelId, () => { void initializeModelEditor() })

watch(
  () => [route.name, route.query.view],
  () => {
    void scrollToVehicleLibraryTarget()
  }
)

onMounted(() => {
  void loadStoreOptions()
  void loadVehicles()
  void loadVehicleModels()
  void initializeModelEditor()
  void loadInventoryCalendar()
  void scrollToVehicleLibraryTarget()
})
</script>

<style scoped>
.model-editor-page { padding: 24px; background: white; border-radius: 12px; max-width: 1200px; width: 100%; box-sizing: border-box; margin: auto; }
.model-editor-page .drawer-actions { position: sticky; bottom: 0; background: white; padding: 16px 0; z-index: 2; }
.structured-field :deep(.el-checkbox) { display: inline-flex; align-items: center; }
.page,
.toolbar,
.drawer-stack {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 10px;
}

.toolbar__actions .el-input {
  width: 280px;
}

.toolbar__actions .el-select {
  width: 140px;
}

.model-panel,
.model-panel__header,
.vehicle-library-panel,
.vehicle-library-panel__header,
.inventory-panel,
.inventory-panel__header {
  display: grid;
  gap: 12px;
}

.model-panel__header,
.vehicle-library-panel__header,
.inventory-panel__header {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}

.model-panel__filters {
  display: grid;
  grid-template-columns: 220px 120px auto;
  gap: 10px;
}

.inventory-panel__filters {
  display: grid;
  grid-template-columns: 280px 220px auto;
  gap: 10px;
  align-items: center;
}

.inventory-summary {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 10px;
}

.inventory-summary > div {
  display: grid;
  gap: 4px;
  padding: 12px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 8px;
  background: rgba(22, 33, 47, 0.02);
}

.inventory-summary span {
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.inventory-summary strong {
  font-size: 20px;
}

.inventory-breakdown {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
}

.inventory-breakdown__item {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 6px;
  background: #fff;
}

.inventory-breakdown__top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 13px;
}

.inventory-breakdown__bar {
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(22, 33, 47, 0.08);
}

.inventory-breakdown__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #409eff;
}

.inventory-alerts {
  display: grid;
  gap: 8px;
}

.transfer-flow-panel {
  display: grid;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 8px;
  background: rgba(22, 33, 47, 0.02);
}

.transfer-flow-kpis,
.transfer-flow-status {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.transfer-flow-kpis {
  justify-content: flex-end;
}

.transfer-flow-kpis span {
  padding: 4px 8px;
  border-radius: 6px;
  background: #fff;
  color: rgba(22, 33, 47, 0.72);
  font-size: 12px;
}

.transfer-flow-status.compact {
  gap: 6px;
}

.vehicle-profile-alerts {
  display: grid;
  gap: 8px;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2,
.drawer-stack h3,
.drawer-stack h4 {
  margin: 0;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.section-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.section-heading--stacked {
  align-items: center;
}

.section-heading__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.section-heading__hint {
  max-width: 280px;
  text-align: right;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.form-grid.single {
  grid-template-columns: 1fr;
}

.form-grid > label {
  display: grid;
  gap: 6px;
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

.full-width {
  width: 100%;
}

.form-grid .full {
  grid-column: 1 / -1;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}

.hidden-file-input,
.file-input {
  width: 100%;
}

.hidden-file-input {
  display: none;
}

.model-hint {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.operation-hero {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}

.operation-hero__meta {
  display: grid;
  justify-items: end;
  gap: 8px;
}

.operations-orders,
.status-card,
.lock-editor-panel {
  padding: 14px 16px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 8px;
  background: rgba(22, 33, 47, 0.02);
}

.order-chip-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
}

.order-chip {
  display: grid;
  gap: 6px;
  padding: 12px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 6px;
  background: #fff;
}

.order-chip__top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.status-card__reason {
  margin: 8px 0 0;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.structured-field {
  display: grid;
  gap: 10px;
  min-width: 0;
}

.structured-field :deep(.el-checkbox-group) {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px 14px;
  padding: 10px 12px;
  border: 1px solid rgba(22, 33, 47, 0.1);
  border-radius: 6px;
  background: #fafbfd;
}

.structured-field :deep(.el-checkbox) { margin-right: 0; min-width: 0; }

.structured-field__label {
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

.structured-field__custom {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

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

.asset-preview,
.asset-gallery__item {
  display: grid;
  gap: 8px;
}

.asset-preview img,
.asset-gallery img {
  display: block;
  width: 100%;
  max-height: 160px;
  object-fit: cover;
  border-radius: 4px;
}

.asset-preview__actions,
.asset-gallery__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.asset-gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
}

.asset-gallery__item {
  padding: 8px;
  border: 1px solid rgba(22, 33, 47, 0.12);
  border-radius: 6px;
  background: #fff;
  cursor: grab;
}

.asset-gallery__item {
  padding: 8px;
  border: 1px solid rgba(22, 33, 47, 0.12);
  border-radius: 4px;
}

.asset-links {
  display: grid;
  gap: 8px;
}

.asset-links__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 6px;
  background: #fff;
}

.lock-calendar {
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 8px;
  overflow: hidden;
}

.lock-calendar__cell {
  width: 100%;
  min-height: 72px;
  padding: 8px;
  border: none;
  background: transparent;
  display: grid;
  align-content: start;
  gap: 6px;
  text-align: left;
  cursor: pointer;
}

.lock-calendar__cell--locked {
  background: rgba(245, 108, 108, 0.08);
}

.lock-calendar__cell--active {
  outline: 2px solid rgba(64, 158, 255, 0.8);
  outline-offset: -2px;
}

.lock-calendar__cell--selected {
  background: rgba(64, 158, 255, 0.14);
}

.lock-calendar__day {
  font-size: 13px;
  color: rgba(22, 33, 47, 0.72);
}

.lock-calendar__count {
  font-size: 12px;
  color: #f56c6c;
}

.lock-editor-panel__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.vehicle-overview {
  padding: 14px 16px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 8px;
  background: rgba(22, 33, 47, 0.02);
}

.vehicle-overview__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.vehicle-overview__label {
  display: block;
  margin-bottom: 4px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}
</style>
