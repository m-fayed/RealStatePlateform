export function deletionConfirmation(listing) {
  if (listing.moderation_status === 'pending') return 'deletePending';
  return listing.refund_eligible === true ? 'deleteWithRefund' : 'deleteWithoutRefund';
}

export function creditHistory({ transactions, refunds = [] }) {
  const refundEntries = refunds.map(({ listing_id, credits, refunded_at }) => ({
    id: `refund:${listing_id}`, credits, created_at: refunded_at, isRefund: true,
  }));
  return [...transactions, ...refundEntries].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}
