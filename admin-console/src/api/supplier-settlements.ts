import { request, requestBlob } from "./http";
export const listCostRuleSuppliers = (keyword = '') => request<{ items: Array<{ id: string; name: string; partnerNo: string }> }>(`/admin/v1/supplier-cost-rules/suppliers?keyword=${encodeURIComponent(keyword)}`);
export const cancelSupplierBatch=(id:string,reason:string)=>request<SettlementBatch>(`/admin/v1/settlement-batches/${encodeURIComponent(id)}/cancel`,{method:'POST',body:JSON.stringify({reason})});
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
  recoveryDueCents?: number;
  recoveredCents?: number;
  remainingPayableCents?: number;
  status: string;
  batchId?: string | null;
  privateCostSnapshot: Record<string, unknown>;
  createdAt: string;
  subjectName?: string;
  paymentReference?: string | null;
  paidAt?: string | null;
  paymentProofAssetIds?: string[];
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
export interface SupplierCredit { id:string; reference:string; amountCents:number; reason:string; status:string; reviewReason?:string|null }
export const listSupplierCredits=(id:string)=>request<SupplierCredit[]>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/credits`);
export const createSupplierCredit=(id:string,body:{reference:string;amountCents:number;reason:string})=>request<SupplierCredit>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/credits`,{method:'POST',body:JSON.stringify(body)});
export const reviewSupplierCredit=(id:string,creditId:string,body:{approved:boolean;reason:string})=>request<SupplierCredit>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/credits/${encodeURIComponent(creditId)}/review`,{method:'POST',body:JSON.stringify(body)});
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
export interface SettlementBatchDetail extends SettlementBatch {
  cancellation?: { reason:string; createdAt:string; settlements:Array<{id:string;subjectId:string;sourceNo?:string|null;approvedCents:number;paidCents:number}> } | null;
  settlements: Array<SupplierSettlement & { subjectName?: string }>;
}
export const getSettlementBatch = (id: string) =>
  request<SettlementBatchDetail>(`/admin/v1/settlement-batches/${encodeURIComponent(id)}`);
export const uploadSettlementPaymentProof = async (id: string, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return request<{ id: string; mimeType: string; url: string }>(
    `/admin/v1/settlement-batches/${encodeURIComponent(id)}/payment-proofs`,
    { method: "POST", body: form },
  );
};
export const settlementPaymentProofUrl = (id: string, assetId: string) =>
  `/admin/v1/settlement-batches/${encodeURIComponent(id)}/payment-proofs/${encodeURIComponent(assetId)}`;
export const getSettlementPaymentProof = (id: string, assetId: string) =>
  requestBlob(settlementPaymentProofUrl(id, assetId));

export interface SupplierRecovery { id:string;reference:string;amountCents:number;receivedAt:string;proofAssetId:string;remark:string;status:string;reviewReason?:string|null;reversal?:{reason:string;reversedAt:string;actorId:string}|null }
export const reverseSupplierRecovery=(id:string,recoveryId:string,reason:string)=>request<SupplierRecovery>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/recoveries/${encodeURIComponent(recoveryId)}/reverse`,{method:'POST',body:JSON.stringify({reason})});
export const listSupplierRecoveries=(id:string)=>request<SupplierRecovery[]>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/recoveries`);
export const createSupplierRecovery=(id:string,body:Pick<SupplierRecovery,'reference'|'amountCents'|'receivedAt'|'proofAssetId'|'remark'>)=>request<SupplierRecovery>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/recoveries`,{method:'POST',body:JSON.stringify(body)});
export const reviewSupplierRecovery=(id:string,recoveryId:string,body:{approved:boolean;reason:string})=>request<SupplierRecovery>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/recoveries/${encodeURIComponent(recoveryId)}/review`,{method:'POST',body:JSON.stringify(body)});
export const uploadSupplierRecoveryProof=(id:string,file:File)=>{const body=new FormData();body.append('file',file);return request<{id:string;mimeType:string}>(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/recovery-proofs`,{method:'POST',body});};
export const downloadSupplierRecoveryProof=(id:string,assetId:string)=>requestBlob(`/admin/v1/supplier-settlements/${encodeURIComponent(id)}/recovery-proofs/${encodeURIComponent(assetId)}`);
