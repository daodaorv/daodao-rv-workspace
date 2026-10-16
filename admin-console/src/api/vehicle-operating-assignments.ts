import { request } from './http'

export interface OperatingAssignment {
  id: string; vehicleId: string; partnerId: string; basisPoints: number | null; status: 'active' | 'ended';
  startedAt: string; endedAt: string | null; reason: string; endReason: string | null;
  vehicle: { id: string; name: string; licensePlate: string | null; sourceType: string; sourceOwnerId: string | null }
  partner: { id: string; name: string; status: string }
}
export interface AssignmentQuery { status?: 'active' | 'ended' | 'all'; page?: number; pageSize?: number; vehicleId?: string; partnerId?: string }
const base = '/admin/v1/cooperation/vehicle-operating-assignments'
function query(input: AssignmentQuery = {}) { const p = new URLSearchParams(); for (const [key, value] of Object.entries(input)) if (value !== undefined && value !== '') p.set(key, String(value)); return p.toString() ? `?${p.toString()}` : '' }
export const listVehicleOperatingAssignments = (input?: AssignmentQuery) => request<{ items: OperatingAssignment[]; total: number; page: number; pageSize: number }>(base + query(input))
export const createVehicleOperatingAssignment = (body: { vehicleId: string; partnerId: string; basisPoints: number | null; reason: string }) => request<OperatingAssignment>(base, { method: 'POST', body: JSON.stringify(body) })
export const transferVehicleOperatingAssignment = (id: string, body: { partnerId: string; basisPoints: number | null; reason: string }) => request<OperatingAssignment>(`${base}/${encodeURIComponent(id)}/transfer`, { method: 'POST', body: JSON.stringify(body) })
export const endVehicleOperatingAssignment = (id: string, reason: string) => request<OperatingAssignment>(`${base}/${encodeURIComponent(id)}/end`, { method: 'POST', body: JSON.stringify({ reason }) })
