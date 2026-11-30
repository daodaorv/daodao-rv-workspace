<template>
	<view class="vehicle-filter" :class="{ 'is-sticky': isSticky }">
		<!-- 顶部筛选栏 -->
		<view class="filter-bar">
			<view 
				v-for="(tab, index) in tabs" 
				:key="index"
				class="filter-tab"
				:class="{ active: activeTab === tab.key || hasValue(tab.key) }"
				@tap="handleTabClick(tab.key)"
			>
				<text>{{ getLabel(tab) }}</text>
				<u-icon 
					:name="activeTab === tab.key ? 'arrow-up-fill' : 'arrow-down-fill'" 
					size="10" 
					:color="activeTab === tab.key || hasValue(tab.key) ? 'var(--dd-nav)' : 'var(--dd-text-muted)'"
				></u-icon>
			</view>
			
			<!-- 排序独立按钮 -->
			<view class="filter-tab sort" @tap="toggleSort">
				<text :class="{ active: sortOrder !== 'default' }">排序</text>
				<view class="sort-icon-group">
					<u-icon name="arrow-up-fill" size="8" :color="sortOrder === 'asc' ? 'var(--dd-nav)' : '#CCC'"></u-icon>
					<u-icon name="arrow-down-fill" size="8" :color="sortOrder === 'desc' ? 'var(--dd-nav)' : '#CCC'"></u-icon>
				</view>
			</view>
		</view>

		<!-- 下拉面板 -->
		<u-popup :show="!!activeTab" @close="closePopup" mode="top" :safeAreaInsetTop="true" customStyle="top: 88rpx">
			<view class="popup-content">
				<view class="options-grid">
					<view 
						v-for="(opt, idx) in currentOptions" 
						:key="idx"
						class="option-chip"
						:class="{ selected: isSelected(opt.value) }"
						@tap="selectOption(opt.value)"
					>
						{{ opt.label }}
					</view>
				</view>
			</view>
		</u-popup>
	</view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { VEHICLE_TYPE_OPTIONS } from '@/types/vehicle-types';

// 类型定义
interface FilterOption {
	label: string;
	value: string;
}

interface FilterTab {
	key: string;
	label: string;
	default: string;
}

interface FilterValues {
	type: string;
	price: string;
	brand: string;
}

const emit = defineEmits<{
	(e: 'filter', data: FilterValues): void
	(e: 'sort', order: string): void
}>();

const isSticky = ref(false); // 可以通过页面滚动监听来改变样式
const activeTab = ref('');
const sortOrder = ref('default');

const tabs = [
	{ key: 'type', label: '车型', default: '车型' },
	{ key: 'price', label: '价格', default: '价格' },
	{ key: 'brand', label: '品牌', default: '品牌' }
];

const optionsMap: Record<string, FilterOption[]> = {
	type: [{ label: '不限', value: '' }, ...VEHICLE_TYPE_OPTIONS],
	price: [
		{ label: '不限', value: '' },
		{ label: '¥500以下', value: '0-500' },
		{ label: '¥500-1000', value: '500-1000' },
		{ label: '¥1000以上', value: '1000-9999' }
	],
	brand: [
		{ label: '不限', value: '' },
		{ label: '上汽大通', value: '上汽大通' },
		{ label: '宇通房车', value: '宇通' },
		{ label: '览众房车', value: '览众' }
	]
};

const filters = ref<FilterValues>({
	type: '',
	price: '',
	brand: ''
});

const currentOptions = computed(() => {
	return optionsMap[activeTab.value] || [];
});

const hasValue = (key: string) => !!filters.value[key as keyof FilterValues];

const getLabel = (tab: FilterTab) => {
	const val = filters.value[tab.key as keyof FilterValues];
	if (!val) return tab.default;
	// 查找 label
	const opt = optionsMap[tab.key].find((o: FilterOption) => o.value === val);
	return opt ? opt.label : tab.default;
};

const isSelected = (val: string) => {
	return (filters.value as Record<string, string>)[activeTab.value] === val;
};

const handleTabClick = (key: string) => {
	if (activeTab.value === key) {
		activeTab.value = '';
	} else {
		activeTab.value = key;
	}
};

const closePopup = () => {
	activeTab.value = '';
};

const selectOption = (val: string) => {
	(filters.value as Record<string, string>)[activeTab.value] = val;
	emit('filter', { ...filters.value });
	closePopup();
};

const toggleSort = () => {
	if (sortOrder.value === 'default') sortOrder.value = 'asc';
	else if (sortOrder.value === 'asc') sortOrder.value = 'desc';
	else sortOrder.value = 'default';
	emit('sort', sortOrder.value);
};

</script>

<style scoped lang="scss">
.vehicle-filter {
	background-color: var(--dd-bg);
	position: sticky;
	top: 0;
	z-index: 99;
	transition: box-shadow 0.3s;
	
	&.is-sticky {
		box-shadow: 0 4rpx 16rpx rgba(0,0,0,0.05);
	}
}

.filter-bar {
	display: flex;
	min-height: 80rpx;
	align-items: center;
	gap: 8rpx;
	padding: 0 24rpx;
}

.filter-tab {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8rpx;
	min-height: 56rpx;
	min-width: 0;
	padding: 0 8rpx;
	border: 1px solid var(--dd-line);
	border-radius: 999rpx;
	background: var(--dd-surface);
	font-size: var(--dd-mini-support);
	color: var(--dd-nav);
	transition: all 0.2s;
	
	&.active {
		background: var(--dd-teal-100);
		border-color: var(--dd-nav);
		font-weight: 600;
	}
	
	&.sort {
		flex: 0 0 auto;
		padding: 0 16rpx;
	}
}

.sort-icon-group {
	display: flex;
	flex-direction: column;
	gap: 2rpx;
}

.popup-content {
	background-color: #FFFFFF;
	padding: 32rpx;
	border-radius: 0 0 24rpx 24rpx;
	box-shadow: 0 8rpx 24rpx rgba(0,0,0,0.05);
}

.options-grid {
	display: flex;
	flex-wrap: wrap;
	gap: 24rpx;
}

.option-chip {
	padding: 16rpx 32rpx;
	background-color: #F7F8FA;
	border-radius: 8rpx;
	font-size: 26rpx;
	color: #333;
	border: 2rpx solid transparent;
	
	&.selected {
		background-color: var(--dd-teal-100);
		color: var(--dd-nav);
		border-color: var(--dd-nav);
		font-weight: bold;
	}
}
</style>