<template><web-view v-if="url" :src="url" /><view v-else class="message">{{ message }}</view></template>
<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { request } from '@/utils/request'
const url=ref(''), message=ref('正在获取本人签署链接')
onLoad(async options=>{
  try{
    if(!options?.id)throw new Error('缺少合同编号')
    const result=await request({url:'/v1/electronic-contracts/'+encodeURIComponent(options.id)+'/signing-link',method:'POST'})
    const value=(result.data as {url:string}).url
    if(!value.startsWith('https://'))throw new Error('签署链接无效')
    url.value=value
  }catch{message.value='签署链接暂不可用，请返回合同列表重试'}
})
</script>
<style scoped>.message{padding:32rpx}</style>
