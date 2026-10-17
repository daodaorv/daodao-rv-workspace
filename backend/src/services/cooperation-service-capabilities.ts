/** 调用方先校验合作方自身门店边界；缺省能力子范围继承该边界，显式空/非法范围拒绝。 */
export function capabilityCoversStores(capability: { storeScopeMode: string; configSnapshot: unknown }, storeIds: readonly string[]) {
  if (capability.storeScopeMode === 'all_stores') return true
  if (capability.storeScopeMode !== 'selected_stores') return false
  const config = capability.configSnapshot
  if (!config || typeof config !== 'object' || Array.isArray(config)) return false
  const configured = (config as Record<string, unknown>).storeIds
  if (configured === undefined) return true
  return Array.isArray(configured) && configured.length > 0 && configured.every(id => typeof id === 'string' && id.trim().length > 0) && storeIds.every(id => configured.includes(id))
}
