<template><web-view v-if="url" :src="url" /><view v-else class="message">{{ message }}</view></template>
<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { isCustomerContract } from '@/utils/customer-contract'
import { request } from '@/utils/request'
const url=ref(''), message=ref('正在获取本人签署链接')
onLoad(async options=>{
  try{
    if(!options?.id)throw new Error('缺少合同编号')
    const path = '/v1/electronic-contracts/' + encodeURIComponent(options.id)
    const detail = await request<{ id: string; businessType: string }>({ url: path, method: 'GET' })
    if (detail.data.id !== options.id || !isCustomerContract(detail.data)) {
      message.value = '该业务暂不支持小程序签署'
      return
    }
    const result = await request({ url: path + '/signing-link', method: 'POST' })
    const value=(result.data as {url:string}).url
    if(!value.startsWith('https://'))throw new Error('签署链接无效')
    url.value=value
  }catch{message.value='签署链接暂不可用，请返回合同列表重试'}
})
</script>
<style scoped lang="scss">
.message {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 32rpx;
  background: $dd-bg;
  color: $dd-text-secondary;
  font-size: $dd-mini-body;
  line-height: $dd-leading-body;
}
</style>
