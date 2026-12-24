// Sales owns submission; QC permissions only control the review actions.
export function canSendToQc(user, lead) {
  const status = lead?.qcSubmissions?.[0]?.status
  return user?.role !== 'QUALITY_CHECKER' && Boolean(user?.id) &&
    !lead?.qcLocked &&
    (lead?.execId || lead?.exec?.id) === user.id && lead?.stage?.label === 'Won' &&
    lead?.status === 'ACTIVE' && !['PENDING', 'APPROVED'].includes(status)
}

export function qcStatusLabel(status) {
  return { PENDING: 'QC Pending', APPROVED: 'Sent to Founder', DECLINED: 'QC Declined' }[status] || 'Not sent'
}

export function approvalStatusLabel(row) {
  if (row.status !== 'APPROVED') return qcStatusLabel(row.status)
  return { PENDING: 'Awaiting Founder', APPROVED: 'Approved by Founder', DECLINED: 'Founder Declined — Stopped' }[row.acquisition?.founderStatus] || 'Awaiting Founder'
}
