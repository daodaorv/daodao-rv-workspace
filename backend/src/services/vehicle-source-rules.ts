export function requiredVehicleSourceRoles(sourceType: string) {
  return sourceType === 'agency' ? ['agency', 'vehicle_source'] : ['vehicle_source']
}

export function vehicleSourceRelationRole(_sourceType: string) {
  return 'vehicle_source'
}
