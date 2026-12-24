const labels: Record<string, string> = {
  draft: '草稿',
  sent: '等待業主確認',
  confirmed: '業主已確認',
  superseded: '已換新版',
  asked: '業主請你修改',
  approved: '業主已同意',
  rejected: '業主已退回',
  pending: '未請款',
  requested: '已請款',
  partial: '部分收款',
  overdue: '逾期未付',
  paid: '已收款',
  open: '處理中',
  handled: '已處理',
  received: '已收到',
  converted: '已轉變更單',
  declined: '不處理',
  replied: '設計師已回覆',
}

function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge badge--${status}`}>{label ?? labels[status] ?? status}</span>
}

export default StatusBadge
