<template>
	<view class="service-grid">
		<view 
			v-for="service in services" 
			:key="service.id"
			class="service-item"
			@tap="handleServiceClick(service)"
		>
			<view class="service-icon" :class="`service-icon--${service.tone}`">
				<image class="service-icon-img" :src="service.icon" mode="aspectFit" />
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
	tone: 'orange' | 'teal';
	isTabBar?: boolean;
}

const services = ref<Service[]>([
	{ id: '1', name: '特惠租车', icon: '/static/icons/home/service-special-offer.png', path: '/pages/business/special-offer/list', tone: 'orange' },
	{ id: '2', name: '托管中心', icon: '/static/icons/home/service-hosting.png', path: '/pages/hosting/index', tone: 'teal' },
	{ id: '3', name: '营地预订', icon: '/static/icons/home/service-campsite.png', path: '/pages/business/campsite/list', tone: 'teal' },
	{ id: '4', name: '房车旅游', icon: '/static/icons/home/service-tour.png', path: '/pages/business/tour/list', tone: 'teal' },
	{ id: '5', name: '企业团建', icon: '/static/icons/home/service-enterprise.png', path: '/pages/business/enterprise/booking', tone: 'teal' },
	{ id: '6', name: '房车商城', icon: '/static/icons/home/service-mall.png', path: '/pages/mall/index', isTabBar: true, tone: 'orange' }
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
	width: 72rpx;
	height: 72rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 20rpx;

	&--orange {
		background-color: var(--dd-orange-100, #FFF3E6);
	}

	&--teal {
		background-color: var(--dd-teal-50, #F2F9FA);
	}
}

.service-icon-img {
	width: 48rpx;
	height: 48rpx;
	display: block;
}

.service-name {
	font-size: var(--dd-mini-support);
	color: $uni-text-color;
	font-weight: 500;
	text-align: center;
	line-height: 1.3;
}
</style>
