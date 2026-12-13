<template>
  <el-button @click="open">待审取还车减免</el-button>
  <el-dialog v-model="visible" append-to-body title="待审取还车减免" width="min(600px,95vw)">
    <p v-if="error" role="alert">{{error}}</p>
    <p v-if="!busy && !items.length && !error">暂无待审申请</p>
    <article v-for="r in items" :key="r.id">
      <strong>{{r.line.serviceOrder.externalOrderNo}} · {{r.line.store.name}} · {{r.line.revision.name}}</strong>
      <p>{{r.discountBps===0?'申请全免':'申请 '+(r.discountBps/1000)+' 折'}}：{{r.reason}}</p>
      <label>审核意见<input v-model.trim="notes[r.id]" maxlength="500" /></label>
      <el-button :disabled="busy || !notes[r.id]" @click="decide(r,'approve')">批准</el-button>
      <el-button :disabled="busy || !notes[r.id]" @click="decide(r,'reject')">驳回</el-button>
    </article>
    <template #footer><el-button :disabled="busy || page===1" @click="load(page-1)">上一页</el-button><el-button :disabled="busy" @click="load(page)">刷新</el-button><el-button :disabled="busy || !more" @click="load(page+1)">下一页</el-button></template>
  </el-dialog>
</template>
<script setup lang="ts">
import {ref} from 'vue'
import {request} from '@/api/http'
interface Row{id:string;reason:string;discountBps:number;line:{serviceOrder:{externalOrderNo:string|null};revision:{name:string};store:{name:string}}}
const base='/admin/v1/handoff-services/discount-requests',visible=ref(false),busy=ref(false),page=ref(1),more=ref(false),error=ref(''),items=ref<Row[]>([]),notes=ref<Record<string,string>>({})
async function read(target:number){items.value=[];more.value=false;const result=await request<{items:Row[];hasMore:boolean}>(base+'/pending?page='+target);items.value=result.items;more.value=result.hasMore;page.value=target}
async function act(fn:()=>Promise<void>){if(busy.value)return;busy.value=true;error.value='';try{await fn()}catch(e){error.value=e instanceof Error?e.message:'操作失败，请刷新'}finally{busy.value=false}}
function load(target:number){return act(()=>read(target))}
function open(){visible.value=true;notes.value={};void load(1)}
function decide(row:Row,action:'approve'|'reject'){return act(async()=>{await request(base+'/'+encodeURIComponent(row.id)+'/decision',{method:'POST',body:JSON.stringify({action,reason:notes.value[row.id]})});delete notes.value[row.id];await read(1)})}
</script>
