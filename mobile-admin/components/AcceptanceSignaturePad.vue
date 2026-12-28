<template>
  <view class="signature-box" :class="{ 'direction-b-signature': directionBHandoff }">
    <text class="signature-copy">请本人手写签名</text>
    <canvas :canvas-id="canvasId" :id="canvasId" class="signature-canvas" :disable-scroll="true" @touchstart="start" @touchmove.stop.prevent="move" @touchend="end" @touchcancel="cancel" />
    <checkbox-group @change="confirmed=$event.detail.value.includes('confirmed')"><label><checkbox value="confirmed" :checked="confirmed" :disabled="busy" />我已核对本版本全部验收资料</label></checkbox-group>
    <button size="mini" :disabled="busy" @click="clear">清除重写</button>
    <button class="signature-confirm" :disabled="busy || !confirmed || !strokes.length" @click="submit">本人签字确认</button>
    <text v-if="error" class="signature-copy">{{ error }}</text>
  </view>
</template>
<script setup>
import { ref, getCurrentInstance, onMounted, watch } from 'vue'
const props=defineProps({submitSignature:{type:Function,required:true},version:{type:Number,required:true},contentHash:{type:String,required:true},directionBHandoff:Boolean})
const emit=defineEmits(['signed'])
const instance=getCurrentInstance()
const canvasId='signature-'+instance.uid
const strokes=ref([]),confirmed=ref(false),busy=ref(false),error=ref('')
let ctx=null,width=0,height=0,current=null
onMounted(()=>{uni.createSelectorQuery().in(instance.proxy).select('#'+canvasId).boundingClientRect(rect=>{if(rect&&!Array.isArray(rect)){width=rect.width;height=rect.height;ctx=uni.createCanvasContext(canvasId,instance.proxy);ctx.setStrokeStyle('#17324d');ctx.setLineWidth(2)}}).exec()})
function point(e){const touch=e.touches?.[0];if(!touch||!width||!height)return null;return{x:Math.max(0,Math.min(1,touch.x/width)),y:Math.max(0,Math.min(1,touch.y/height))}}
function start(e){if(busy.value)return;const p=point(e);if(!p)return;current=[p];strokes.value.push(current)}
function move(e){if(!current||busy.value)return;const p=point(e);if(!p)return;const last=current[current.length-1];current.push(p);ctx.beginPath();ctx.moveTo(last.x*width,last.y*height);ctx.lineTo(p.x*width,p.y*height);ctx.stroke();ctx.draw(true)}
function end(){current=null}
function clear(){strokes.value=[];current=null;confirmed.value=false;error.value='';if(ctx){ctx.clearRect(0,0,width,height);ctx.draw()}}
function cancel(){clear();error.value='签字中断，请重新签写'}
watch(()=>[props.version,props.contentHash],clear)
async function submit(){if(busy.value||!confirmed.value||!strokes.value.length)return;busy.value=true;error.value='';try{await props.submitSignature({expectedVersion:props.version,contentHash:props.contentHash,confirmed:confirmed.value,strokes:strokes.value});clear();emit('signed')}catch(e){error.value=e.message||'签字保存失败，笔迹已保留'}finally{busy.value=false}}
</script>
<style scoped>
.signature-box{margin:24rpx 0;padding:16rpx;background:#fff;color:#17324d}
.signature-canvas{width:100%;height:220px;background:#fff;border:1px solid #8293a5}
.signature-copy{display:block;margin:12rpx 0}
.direction-b-signature { background: var(--dd-surface); color: var(--dd-ink); }
.direction-b-signature .signature-canvas { border-color: var(--dd-line); border-radius: var(--dd-radius); }
.direction-b-signature label {
  display: flex;
  align-items: center;
  min-height: 96rpx;
  color: var(--dd-ink);
}
.direction-b-signature button {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 88rpx;
  margin: 8rpx 0;
  padding: 12rpx 16rpx;
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  font-size: var(--dd-mobile-button);
  line-height: var(--dd-leading-title);
}
.direction-b-signature button::after { border: 0; }
.direction-b-signature .signature-confirm {
  background: var(--dd-action-primary);
  color: var(--dd-action-primary-text);
  border-color: var(--dd-action-primary);
}
.direction-b-signature .signature-confirm:not([disabled]):hover,
.direction-b-signature .signature-confirm:not([disabled]):active,
.direction-b-signature .signature-confirm.button-hover:not([disabled]) {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
  border-color: var(--dd-orange-700);
}
.direction-b-signature button[disabled] {
  color: var(--dd-text-secondary);
  background: var(--dd-line-soft);
  border-color: var(--dd-line);
}
</style>
