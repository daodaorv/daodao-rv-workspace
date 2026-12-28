<template>
  <view class="signature-box">
    <text class="signature-copy">请本人手写签名</text>
    <canvas :canvas-id="canvasId" :id="canvasId" class="signature-canvas" :disable-scroll="true" @touchstart="start" @touchmove.stop.prevent="move" @touchend="end" @touchcancel="cancel" />
    <checkbox-group class="signature-confirmation" @change="confirmed=$event.detail.value.includes('confirmed')"><label><checkbox value="confirmed" :checked="confirmed" :disabled="busy" />我已核对本版本全部验收资料</label></checkbox-group>
    <button class="signature-clear" size="mini" :disabled="busy" @click="clear">清除重写</button>
    <button class="signature-submit" :disabled="busy || !confirmed || !strokes.length" @click="submit">本人签字确认</button>
    <text v-if="error" class="signature-copy">{{ error }}</text>
  </view>
</template>
<script setup>
import { ref, getCurrentInstance, onMounted, watch } from 'vue'
const props=defineProps({submitSignature:{type:Function,required:true},version:{type:Number,required:true},contentHash:{type:String,required:true}})
const emit=defineEmits(['signed'])
const instance=getCurrentInstance()
const canvasId='signature-'+instance.uid
const strokes=ref([]),confirmed=ref(false),busy=ref(false),error=ref('')
let ctx=null,width=0,height=0,current=null
onMounted(()=>{uni.createSelectorQuery().in(instance.proxy).select('#'+canvasId).boundingClientRect(rect=>{if(rect){width=rect.width;height=rect.height;ctx=uni.createCanvasContext(canvasId,instance.proxy);ctx.setStrokeStyle('#17324d');ctx.setLineWidth(2)}}).exec()})
function point(e){const touch=e.touches?.[0];if(!touch||!width||!height)return null;return{x:Math.max(0,Math.min(1,touch.x/width)),y:Math.max(0,Math.min(1,touch.y/height))}}
function start(e){if(busy.value)return;const p=point(e);if(!p)return;current=[p];strokes.value.push(current)}
function move(e){if(!current||busy.value)return;const p=point(e);if(!p)return;const last=current[current.length-1];current.push(p);ctx.beginPath();ctx.moveTo(last.x*width,last.y*height);ctx.lineTo(p.x*width,p.y*height);ctx.stroke();ctx.draw(true)}
function end(){current=null}
function clear(){strokes.value=[];current=null;confirmed.value=false;error.value='';if(ctx){ctx.clearRect(0,0,width,height);ctx.draw()}}
function cancel(){clear();error.value='签字中断，请重新签写'}
watch(()=>[props.version,props.contentHash],clear)
async function submit(){busy.value=true;error.value='';try{await props.submitSignature({expectedVersion:props.version,contentHash:props.contentHash,confirmed:confirmed.value,strokes:strokes.value});clear();emit('signed')}catch(e){error.value=e.message||'签字保存失败，笔迹已保留'}finally{busy.value=false}}
</script>
<style scoped lang="scss">
.signature-box {
  margin: $uni-spacing-md 0;
  padding: $uni-spacing-sm;
  border: 1px solid $dd-line;
  border-radius: $dd-radius;
  background: $dd-bg;
  color: $dd-ink;
}

.signature-canvas {
  box-sizing: border-box;
  width: 100%;
  height: 220px;
  border: 1px solid $dd-line;
  border-radius: $dd-radius;
  background: $dd-surface;
}

.signature-copy {
  display: block;
  margin: $uni-spacing-sm 0;
}

.signature-confirmation {
  margin: $uni-spacing-sm 0;
}

.signature-clear,
.signature-submit {
  margin: 0;
  border-radius: $dd-radius;
}

.signature-clear {
  border: 1px solid $dd-teal-700;
  background: $dd-surface;
  color: $dd-teal-700;
}

.signature-submit {
  min-height: 88rpx;
  margin-top: $uni-spacing-sm;
  background: $dd-orange-600;
  color: var(--dd-action-primary-text);
  font-size: $dd-mini-button;
}
.signature-submit:not([disabled]):hover,
.signature-submit:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}

.signature-submit[disabled] {
  background: $dd-line;
  color: $dd-text-secondary;
}

.signature-clear::after,
.signature-submit::after {
  border: 0;
}
</style>
