<template>
  <section>
    <p>请本人核对全部验收内容与照片后签字。</p>
    <canvas ref="canvas" width="600" height="240" class="signature-pad" aria-label="手写签字区" @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="cancel" />
    <el-checkbox v-model="confirmed" :disabled="busy">我已核对本版本的验收内容、照片和损坏说明</el-checkbox>
    <div><el-button :disabled="busy" @click="clear">清除重写</el-button><el-button type="primary" :disabled="!confirmed || !strokes.length" :loading="busy" @click="submit">本人签字确认</el-button></div>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { request } from '../../api/http'
type Point = { x: number; y: number }
const props=defineProps<{path:string;version:number;contentHash:string}>()
const emit=defineEmits<{ signed: [] }>()
const canvas=ref<HTMLCanvasElement|null>(null),strokes=ref<Point[][]>([]),confirmed=ref(false),busy=ref(false),error=ref('')
let current:Point[]|null=null, pointer:number|null=null
function point(e:PointerEvent){const r=canvas.value!.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}}
function start(e:PointerEvent){if(busy.value||pointer!==null)return;pointer=e.pointerId;canvas.value!.setPointerCapture(pointer);current=[point(e)];strokes.value.push(current)}
function move(e:PointerEvent){if(!current||pointer!==e.pointerId)return;const next=point(e),last=current[current.length-1];current.push(next);const ctx=canvas.value!.getContext('2d')!;ctx.lineWidth=2;ctx.strokeStyle='#162e43';ctx.beginPath();ctx.moveTo(last.x*600,last.y*240);ctx.lineTo(next.x*600,next.y*240);ctx.stroke()}
function end(e:PointerEvent){if(pointer!==e.pointerId)return;move(e);current=null;pointer=null}
function cancel(){clear();error.value='签字被中断，请重新签写'}
function clear(){strokes.value=[];current=null;pointer=null;confirmed.value=false;canvas.value?.getContext('2d')?.clearRect(0,0,600,240);error.value=''}
watch(()=>[props.version,props.contentHash],clear)
async function submit(){busy.value=true;error.value='';try{await request(props.path,{method:'POST',body:JSON.stringify({expectedVersion:props.version,contentHash:props.contentHash,confirmed:confirmed.value,strokes:strokes.value})});clear();emit('signed')}catch(e){error.value=e instanceof Error?e.message:'签字保存失败，笔迹已保留'}finally{busy.value=false}}
</script>
<style scoped>
.signature-pad{display:block;width:100%;max-width:600px;height:240px;background:#fff;border:1px solid #8897a8;touch-action:none}
</style>
