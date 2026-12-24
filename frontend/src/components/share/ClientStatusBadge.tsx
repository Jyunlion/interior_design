import StatusBadge from '../StatusBadge.tsx'

const clientLabels: Record<string, string> = {
  sent: '等您確認',
  confirmed: '您已確認',
  approved: '您已同意',
  rejected: '您已退回',
  superseded: '已換新版',
}

function ClientStatusBadge({ status }: { status: string }) {
  return <StatusBadge status={status} label={clientLabels[status]} />
}

export default ClientStatusBadge
