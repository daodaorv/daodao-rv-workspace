<template>
  <view class="page">
    <text class="title">卖车寄售</text>
    <view class="card">
      <text class="label">品牌、型号和车辆情况</text>
      <textarea v-model="brandModelText" placeholder="请输入品牌、型号和车辆情况" />
      <text class="label">联系电话</text>
      <input v-model="phone" type="number" placeholder="联系电话" />
      <button @tap="chooseImage">上传车辆图片（{{ images.length }}/20）</button>
      <view v-if="images.length" class="images">
        <image v-for="item in images" :key="item" :src="item" mode="aspectFill" />
      </view>
    </view>
    <button class="primary" :loading="saving" @tap="submit">提交评估资料</button>
  </view>
</template>
<script setup lang="ts">import { ref } from 'vue'; import { submitSellApplication,uploadSellApplicationImage } from '@/api/mall'; const brandModelText=ref('');const phone=ref('');const images=ref<string[]>([]);const saving=ref(false);async function chooseImage(){if(images.value.length>=20)return;uni.chooseImage({count:Math.min(9,20-images.value.length),sizeType:['compressed'],sourceType:['album','camera'],success:res=>{images.value.push(...res.tempFilePaths)}})}async function submit(){if(!brandModelText.value.trim()||!phone.value.trim()){uni.showToast({title:'请填写车辆和联系电话',icon:'none'});return}saving.value=true;try{const application=await submitSellApplication({brandModelText:brandModelText.value,contact:{phone:phone.value},vehicleInfo:{description:brandModelText.value}});for(const path of images.value)await uploadSellApplicationImage(application.id,path);uni.showToast({title:'资料已提交',icon:'success'});setTimeout(()=>uni.navigateBack(),500)}catch(e){uni.showToast({title:e instanceof Error?e.message:'提交失败',icon:'none'})}finally{saving.value=false}}</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  box-sizing: border-box;
  padding: 24rpx;
  background: $uni-bg-color;
  color: $uni-text-color;
}
.title {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
  margin-bottom: 24rpx;
}
.card {
  background: $uni-bg-color-card;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-sm;
  padding: 24rpx;
  margin-bottom: 24rpx;
}
.label {
  display: block;
  font-size: $uni-font-size-base;
  font-weight: 600;
  margin-bottom: 12rpx;
}
textarea,
input {
  box-sizing: border-box;
  width: 100%;
  margin-bottom: 24rpx;
  padding: 20rpx;
  border: 1px solid $uni-border-color;
  border-radius: $uni-radius-btn;
}
textarea {
  height: 220rpx;
}
input {
  height: 88rpx;
}
.images {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 16rpx;
}
.images image {
  width: 144rpx;
  height: 144rpx;
  border-radius: $uni-radius-xs;
}
button {
  margin: 0;
  min-height: 88rpx;
  border: 1px solid $uni-color-secondary;
  border-radius: $uni-radius-btn;
  background: $uni-bg-color-card;
  color: $uni-color-secondary;
  font-size: $uni-font-size-md;
}
.primary {
  background: $uni-color-primary;
  border-color: $uni-color-primary;
  color: $uni-text-color-inverse;
}
button::after {
  border: 0;
}
</style>
