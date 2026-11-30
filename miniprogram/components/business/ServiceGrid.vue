<template>
	<view class="service-grid">
		<view 
			v-for="(service, index) in services" 
			:key="index"
			class="service-item"
			@tap="handleServiceClick(service)"
		>
			<view class="service-icon">
				<u-icon :name="service.icon" size="32" color="var(--dd-nav)"></u-icon>
			</view>
			<text class="service-name">{{ service.name }}</text>
		</view>
	</view>
</template>

<script setup lang="ts">
import { ref } from 'vue';

interface Service {
	id: string;
	name: string;
	icon: string;
	path: string;
	isTabBar?: boolean;
}

const services = ref<Service[]>([
	{ id: '1', name: '特惠租车', icon: 'gift-fill', path: '/pages/business/special-offer/list' },
	{ id: '3', name: '托管中心', icon: 'home-fill', path: '/pages/hosting/index' },
	{ id: '4', name: '营地预订', icon: 'map-fill', path: '/pages/business/campsite/list' },
	{ id: '5', name: '房车旅游', icon: 'car-fill', path: '/pages/business/tour/list' },
	{ id: '6', name: '企业团建', icon: 'order', path: '/pages/business/enterprise/booking' }
]);

const handleServiceClick = (service: Service) => {
	if (service.isTabBar) {
		uni.switchTab({ url: service.path });
	} else {
		uni.navigateTo({ url: service.path });
	}
};
</script>

<style scoped lang="scss">
.service-grid {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 24rpx;
	padding: 20rpx;
	background-color: var(--dd-surface);
	border: 1px solid var(--dd-line);
	border-radius: $uni-radius-lg;
	box-shadow: var(--dd-shadow-card);
	margin-bottom: 24rpx;
}

.service-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8rpx;
	min-height: 96rpx;
	
	&:active {
		transform: scale(0.95);
	}
}

.service-icon {
	width: 64rpx;
	height: 64rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--dd-teal-100);
	border-radius: $uni-radius-lg;
}

.service-name {
	font-size: var(--dd-mini-support);
	color: $uni-text-color;
	font-weight: 500;
	text-align: center;
	line-height: 1.3;
}
</style>
