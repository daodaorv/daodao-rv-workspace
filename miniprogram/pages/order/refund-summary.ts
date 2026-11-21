import type { RefundSummary } from '../../types/order'

const publicRefundReasons = new Map([
	['customer', '客户取消'], ['admin', '管理员取消'], ['timeout', '支付超时'],
	['contract_refusal', '拒签租赁合同'], ['pickup_refusal', '拒绝取车'], ['inventory_refusal', '库存确认未通过'],
	['用户取消租赁订单', '客户取消'], ['管理端取消租赁订单', '管理员取消'], ['pc 管理端取消订单', '管理员取消'], ['admin-console detail cancel', '管理员取消'],
	['用户明确拒签租赁主合同', '拒签租赁合同'], ['无库存', '库存确认未通过'],
	['订单创建后30分钟内未完成支付，订单自动取消', '支付超时'],
	['支付成功后4小时内未确认库存，订单自动取消并原路退款', '库存确认超时']
]);

export function getKnownPublicRefundReason(reason: string) {
	return publicRefundReasons.get(reason.trim().toLowerCase());
}

export function getPublicRefundReason(value: string) {
	const reason = value.trim();
	if (reason.startsWith('订单改价退款：')) return '订单改价退款';
	if (reason.startsWith('用户拒绝提车：')) return '拒绝取车';
	return getKnownPublicRefundReason(reason) ?? (/^(?:unknown|constructor|__proto__|[a-z][a-z0-9]*(?:[_-][a-z0-9]+)+)$/i.test(reason) ? '退款原因待核查' : '');
}

export function getRentalRefundSummaryCard(summary?: RefundSummary | null) {
	if (!summary || (!summary.items?.length && !summary.settlement)) return null;
	const statuses = new Map(Object.entries({ pending: '待审核', pending_review: '待审核', approved: '已审核', submitting: '提交中', processing: '退款处理中', succeeded: '已退款', failed: '退款失败', rejected: '已驳回', closed: '已关闭', abnormal: '退款异常' }));
	const settlements = new Map(Object.entries({ pending: '待结算', processing: '结算处理中', completed: '已结算', failed: '结算失败' }));
	const benefits = new Map([['none', '无需返还'], ['completed', '已返还'], ['pending', '待返还']]);
	const settlementStatusText = settlements.get(summary.settlement?.settlementStatus?.trim().toLowerCase() ?? '') ?? '结算状态待核查';
	const reason = summary.items?.[0]?.reason?.trim() ?? '';
	return {
		totalAmount: Number(summary.totalAmount || 0).toFixed(2),
		statusText: summary.items?.length
			? statuses.get(summary.latestStatus?.trim().toLowerCase() ?? '') ?? '退款状态待核查'
			: settlementStatusText,
		hasRefundOrders: Boolean(summary.items?.length),
		reasonText: getPublicRefundReason(reason),
		settlement: summary.settlement ? {
			statusText: settlementStatusText,
			depositAmount: Number(summary.settlement.depositAmount || 0).toFixed(2),
			benefitRefundAmount: Number(summary.settlement.benefitRefundAmount || 0).toFixed(2),
			benefitStatusText: benefits.get(summary.settlement.benefitRefundStatus?.trim().toLowerCase() ?? '') ?? '返还状态待核查'
		} : null
	};
}
