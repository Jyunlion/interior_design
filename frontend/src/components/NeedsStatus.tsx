import type { LinkOpen, NeedList } from '../api/types.ts'
import { formatDateTime } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import { needChanges, needLineOf, needsProgressText } from '../lib/needs.ts'
import NeedVersion from './NeedVersion.tsx'
import StatusBadge from './StatusBadge.tsx'

function statusOf({ awaiting, sentAt }: NeedList): { status: string; label: string } {
  if (!awaiting) {
    return { status: 'confirmed', label: '業主已確認' }
  }
  return sentAt ? { status: 'sent', label: '等業主確認' } : { status: 'draft', label: '還沒傳給業主' }
}

export function NeedsStatus({ list, opened }: { list: NeedList; opened?: LinkOpen }) {
  const [latest] = list.confirmations
  const { status, label } = statusOf(list)
  const changes = list.awaiting && latest ? needChanges(latest.lines, list.needs.map(needLineOf)) : []
  return (
    <section className="stack" aria-label="確認狀態">
      <p className="row need-status">
        <StatusBadge status={status} label={label} />
        <span className="muted">{needsProgressText(list.needs)}</span>
      </p>
      {status === 'sent' && <p className="muted">{openedLabel(opened)}</p>}
      {!list.awaiting && latest && (
        <p className="muted">
          第 {latest.version} 版，{latest.confirmedBy} 於 {formatDateTime(latest.confirmedAt)} 確認
        </p>
      )}
      {changes.length > 0 && (
        <div className="notice notice--warning need-notice">
          <p>第 {latest.version} 版確認後有修改，要再請業主確認：</p>
          <ul className="need-changes">
            {changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export function NeedConfirmations({ list }: { list: NeedList }) {
  if (list.confirmations.length === 0) {
    return null
  }
  return (
    <details>
      <summary>業主確認紀錄（{list.confirmations.length}）</summary>
      {list.confirmations.map((confirmation) => (
        <section key={confirmation.version} className="card stack need-record">
          <p className="group__title">
            第 {confirmation.version} 版・{confirmation.confirmedBy} 於 {formatDateTime(confirmation.confirmedAt)} 確認
          </p>
          <NeedVersion lines={confirmation.lines} />
        </section>
      ))}
    </details>
  )
}
