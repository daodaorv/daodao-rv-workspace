import { request } from "./http";
export interface SupplierSettlement {
  id: string;
  subjectId: string;
  subjectType: string;
  sourceType: string;
  sourceId: string;
  sourceNo?: string;
  quotedCents?: number;
  approvedCents: number;
  paidCents: number;
  status: string;
  batchId?: string | null;
  privateCostSnapshot: Record<string, unknown>;
  createdAt: string;
}
export const listSupplierSettlements = (page = 1) =>
  request<{ items: SupplierSettlement[]; total: number }>(
    `/admin/v1/supplier-settlements?page=${page}`,
  );
export const createSupplierSettlement = (body: Record<string, unknown>) =>
  request<SupplierSettlement>("/admin/v1/supplier-settlements", {
    method: "POST",
    body: JSON.stringify(body),
  });
export const approveSupplierSettlement = (id: string) =>
  request<SupplierSettlement>(
    `/admin/v1/supplier-settlements/${encodeURIComponent(id)}/approve`,
    { method: "POST" },
  );
export interface SupplierCostRule {
  id: string;
  resourceType: "campsite" | "tour";
  resourceId: string;
  supplierId: string;
  feeType: string;
  quotedCents: number;
  version: number;
  status: string;
}
export const listSupplierCostRules = (
  resourceType: "campsite" | "tour",
  resourceId: string,
) =>
  request<SupplierCostRule[]>(
    `/admin/v1/supplier-cost-rules?resourceType=${resourceType}&resourceId=${encodeURIComponent(resourceId)}`,
  );
export const saveSupplierCostRule = (body: {
  resourceType: "campsite" | "tour";
  resourceId: string;
  supplierId: string;
  feeType: string;
  quotedCents: number;
  expectedVersion?: number;
}) =>
  request<SupplierCostRule>("/admin/v1/supplier-cost-rules", {
    method: "PUT",
    body: JSON.stringify(body),
  });
export interface SettlementBatch {
  id: string;
  batchNo: string;
  batchType: string;
  status: string;
  totalCents: number;
  paymentReference?: string | null;
  paymentProofAssetIds?: string[];
  createdAt: string;
  _count?: { settlements: number };
}
export const listSettlementBatches = () =>
  request<SettlementBatch[]>("/admin/v1/settlement-batches");
export const createSettlementBatch = (settlementIds: string[]) =>
  request<SettlementBatch>("/admin/v1/settlement-batches", {
    method: "POST",
    body: JSON.stringify({ settlementIds }),
  });
export const reviewSettlementBatch = (id: string) =>
  request<SettlementBatch>(
    `/admin/v1/settlement-batches/${encodeURIComponent(id)}/review`,
    { method: "POST" },
  );
export const paySettlementBatch = (
  id: string,
  body: { paymentReference: string; paymentProofAssetIds?: string[] },
) =>
  request<SettlementBatch>(
    `/admin/v1/settlement-batches/${encodeURIComponent(id)}/pay`,
    { method: "POST", body: JSON.stringify(body) },
  );
