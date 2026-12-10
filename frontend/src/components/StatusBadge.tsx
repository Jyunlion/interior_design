const labels: Record<string, string> = {
  draft: '草稿',
  sent: '等待業主確認',
  confirmed: '業主已確認',
  approved: '業主已同意',
  rejected: '業主已退回',
  pending: '未請款',
  requested: '已請款',
  overdue: '逾期未付',
  paid: '已收款',
  open: '處理中',
  handled: '已處理',
}

function StatusBadge({ status }: { status: string }) {
  return <span className={`badge badge--${status}`}>{labels[status] ?? status}</span>
}

export default StatusBadge
