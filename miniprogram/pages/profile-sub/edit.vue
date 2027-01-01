<template>
	<view class="edit-profile-page">
		<view class="form-list">
			<!-- 头像 -->
			<view class="form-item avatar-item" @tap="chooseAvatar">
				<text class="label">头像</text>
				<view class="right-content">
					<image class="avatar" :src="userInfo.avatar" mode="aspectFill"></image>
					<u-icon name="arrow-right" size="14" color="var(--dd-text-muted)"></u-icon>
				</view>
			</view>
			
			<!-- 昵称 -->
			<view class="form-item">
				<text class="label">昵称</text>
				<input 
					class="input" 
					name="text" 
					v-model="userInfo.nickname" 
					placeholder="请输入昵称" 
					placeholder-class="placeholder"
				/>
			</view>
			
			<!-- 性别 -->
			<view class="form-item">
				<text class="label">性别</text>
				<picker 
					class="picker-box" 
					:range="genderOptions" 
					:value="genderIndex" 
					@change="onGenderChange"
				>
					<view class="picker-value">
						<text v-if="userInfo.gender">{{ userInfo.gender }}</text>
						<text v-else class="placeholder">请选择性别</text>
						<u-icon name="arrow-right" size="14" color="var(--dd-text-muted)"></u-icon>
					</view>
				</picker>
			</view>
			
			<!-- 手机号 -->
			<view class="form-item">
				<text class="label">手机号</text>
				<view class="right-content">
					<text class="value">{{ userInfo.mobile || '未绑定' }}</text>
					<u-icon name="arrow-right" size="14" color="var(--dd-text-muted)"></u-icon>
				</view>
			</view>
			
			<!-- 生日 -->
		</view>
		
		<view class="btn-box">
			<button class="save-btn" @tap="handleSave" :loading="saving">保存</button>
		</view>
	</view>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { useUserStore } from '@/stores/user';
import { updateUserProfile } from '@/api/auth';
import { uploadAvatarImage } from '@/api/upload';
import { logger } from '@/utils/logger';

const userStore = useUserStore();
const saving = ref(false);
const genderOptions = ['男', '女', '保密'];

const userInfo = ref({
	avatar: '',
	avatarAssetId: '',
	nickname: '',
	gender: '',
	mobile: ''
});

const genderIndex = computed(() => {
	const index = genderOptions.indexOf(userInfo.value.gender);
	return index >= 0 ? index : 0;
});

const chooseAvatar = () => {
	uni.chooseImage({
		count: 1,
		sizeType: ['compressed'],
		sourceType: ['album', 'camera'],
		success: (res) => {
			uni.showLoading({ title: '上传中...' });
			uploadAvatarImage(res.tempFilePaths[0]).then((assetId) => {
				userInfo.value.avatarAssetId = assetId;
				userInfo.value.avatar = res.tempFilePaths[0];
				uni.hideLoading();
				uni.showToast({ title: '上传成功', icon: 'none' });
			}).catch((error) => {
				uni.hideLoading();
				uni.showToast({ title: error?.message || '上传失败', icon: 'none' });
			});
		}
	});
};

const onGenderChange = (e: any) => {
	userInfo.value.gender = genderOptions[e.detail.value];
};

const handleSave = async () => {
	if (!userInfo.value.nickname.trim()) {
		uni.showToast({ title: '请输入昵称', icon: 'none' });
		return;
	}

	try {
		saving.value = true;

		// 调用更新用户资料接口
		const updated = await updateUserProfile({
			nickname: userInfo.value.nickname,
			...(userInfo.value.avatarAssetId ? { avatarAssetId: userInfo.value.avatarAssetId } : {}),
			gender: genderOptions.indexOf(userInfo.value.gender),
		});

		// 更新本地用户信息
		userStore.updateUserInfo({
			nickname: userInfo.value.nickname,
			avatar: updated.avatar,
			avatarAssetId: updated.avatarAssetId
		});

		uni.showToast({ title: '保存成功', icon: 'success' });
		setTimeout(() => {
			uni.navigateBack();
		}, 1500);
	} catch (error: any) {
		logger.error('[编辑资料] 保存失败:', error);
		uni.showToast({
			title: error.message || '保存失败',
			icon: 'none'
		});
	} finally {
		saving.value = false;
	}
};

onLoad(() => {
	// 从 userStore 加载用户信息
	if (userStore.userInfo) {
		userInfo.value = {
			avatar: userStore.userInfo.avatar || '/static/default-avatar.png',
			avatarAssetId: userStore.userInfo.avatarAssetId || '',
			nickname: userStore.userInfo.nickname || '',
			gender: userStore.userInfo.gender ? genderOptions[userStore.userInfo.gender] : '',
			mobile: userStore.userInfo.phone || ''
		};
		logger.debug('[编辑资料] 加载用户信息:', userInfo.value);
	}
});
</script>

<style scoped lang="scss">
.edit-profile-page {
	min-height: 100vh;
	background-color: var(--dd-bg);
	padding-top: 20rpx;
}

.form-list {
	background-color: var(--dd-surface);
	padding: 0 $uni-spacing-lg;
}

.form-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: $uni-spacing-lg 0;
	border-bottom: 1rpx solid var(--dd-line-soft);

	&:last-child {
		border-bottom: none;
	}

	&.avatar-item {
		padding: 20rpx 0;
	}
}

.label {
	font-size: 30rpx;
	color: var(--dd-ink);
	width: 160rpx;
}

.right-content {
	flex: 1;
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: $uni-spacing-xs;
}

.avatar {
	width: 100rpx;
	height: 100rpx;
	border-radius: 50%;
	background-color: var(--dd-bg);
}

.input {
	flex: 1;
	text-align: right;
	font-size: 30rpx;
	color: var(--dd-ink);
}

.picker-box {
	flex: 1;
}

.picker-value {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: $uni-spacing-xs;
	font-size: 30rpx;
	color: var(--dd-ink);
}

.placeholder {
	color: var(--dd-text-muted);
}

.value {
	font-size: 30rpx;
	color: var(--dd-text-muted);
}

.btn-box {
	margin: 60rpx $uni-spacing-lg;
}

.save-btn {
	background: var(--dd-action-primary);
	color: var(--dd-action-primary-text);
	font-size: 32rpx;
	font-weight: bold;
	border-radius: $uni-radius-btn;
	transition: all 0.3s ease;

	&:active {
		opacity: 0.8;
		transform: scale(0.98);
	}

	&::after {
		border: none;
	}
}
.save-btn:not([disabled]):hover,
.save-btn:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
