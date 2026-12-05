<template>
  <el-dialog v-if="!workspace || workspaceTarget" :model-value="modelValue" :title="title" :append-to="workspace ? workspaceTarget : undefined" :modal-class="workspace ? 'vehicle-workspace-overlay' : 'workspace-panel-overlay'" fullscreen class="full-page-panel" :class="{ 'full-page-panel--with-footer': $slots.footer }" :close-on-click-modal="false" destroy-on-close @update:model-value="$emit('update:modelValue', $event)">
    <div class="full-page-panel__body"><slot /></div>
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </el-dialog>
</template>
<script setup lang="ts">
import { onMounted, shallowRef } from 'vue'

const workspaceTarget = shallowRef<HTMLElement>()
onMounted(() => { workspaceTarget.value = document.getElementById('admin-workspace') ?? document.body })
defineProps<{ modelValue: boolean; title: string; workspace?: boolean }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>
<style>
.full-page-panel.el-dialog{padding:0;background:#f5f7fa}.full-page-panel .el-dialog__header{position:sticky;top:0;background:#fff;padding:22px 32px;border-bottom:1px solid #e4e7ed;z-index:10;margin:0}.full-page-panel .el-dialog__body{padding:24px 32px}.full-page-panel__body{max-width:1440px;margin:auto;min-width:0}.full-page-panel__body .form-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;background:#fff;padding:24px;border:1px solid #e4e7ed;border-radius:12px}.full-page-panel__body .form-grid>label{display:flex;flex-direction:column;gap:8px;min-width:0}.full-page-panel__body .full{grid-column:1/-1}.full-page-panel__body .vehicle-spec-editor{grid-column:1/-1;background:#f8fafc;padding:20px;border:1px solid #e4e7ed;border-radius:10px}.full-page-panel__body .drawer-stack{display:grid;gap:20px}.full-page-panel__body .drawer-stack>section{background:white;padding:24px;border:1px solid #e4e7ed;border-radius:12px}.full-page-panel__body .drawer-actions{position:sticky;bottom:0;display:flex;justify-content:flex-end;gap:12px;background:#fff;padding:18px 24px;border-top:1px solid #e4e7ed;z-index:5}.full-page-panel__body .el-input-number,.full-page-panel__body .el-date-editor,.full-page-panel__body .el-select{max-width:100%}@media(max-width:1000px){.full-page-panel__body .form-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:640px){.full-page-panel .el-dialog__body{padding:12px}.full-page-panel__body .form-grid{grid-template-columns:1fr;padding:16px}}

.vehicle-workspace-overlay.el-overlay,
.vehicle-workspace-overlay > .el-overlay-dialog {
  position: absolute;
  inset: 0;
}
.vehicle-workspace-overlay .full-page-panel.el-dialog {
  width: 100%;
  max-width: none;
  margin: 0;
}
.vehicle-workspace-overlay .full-page-panel.el-dialog,
.full-page-panel--with-footer.el-dialog {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.vehicle-workspace-overlay .full-page-panel > .el-dialog__body,
.full-page-panel--with-footer > .el-dialog__body {
  flex: 1;
  min-height: 0;
  max-height: none;
  overflow: auto;
}
.full-page-panel--with-footer > .el-dialog__header,
.full-page-panel--with-footer > .el-dialog__footer {
  flex: none;
}
.full-page-panel--with-footer > .el-dialog__footer {
  padding: 16px 24px;
  background: white;
  border-top: 1px solid #e4e7ed;
}
</style>
