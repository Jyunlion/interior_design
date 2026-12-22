import type { ReactNode } from 'react'
import type { LinkOpen, ListConfirmation } from '../api/types.ts'
import { editedSinceSent, listStatus, type SharedListState } from '../lib/clientList.ts'
import { formatDateTime } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import StatusBadge from './StatusBadge.tsx'

type StatusProps = { list: SharedListState; summary: string; changes: string[]; editedHint?: string; opened?: LinkOpen }

export function ClientListStatus({ list, summary, changes, editedHint, opened }: StatusProps) {
  const [latest] = list.confirmations
  const { status, label } = listStatus(list)
  return (
    <section className="stack" aria-label="確認狀態">
      <p className="row need-status">
        <StatusBadge status={status} label={label} />
        <span className="muted">{summary}</span>
      </p>
      {status === 'sent' && <p className="muted">{openedLabel(opened)}</p>}
      {!list.awaiting && latest && (
        <p className="muted">
          第 {latest.version} 版，{latest.confirmedBy} 於 {formatDateTime(latest.confirmedAt)} 確認
        </p>
      )}
      {changes.length > 0 && (
        <div className="notice notice--warning need-notice">
          <p>{editedSinceSent(list) ? '業主的連結還是上次傳的內容，這些修改還沒傳：' : `第 ${latest?.version} 版確認後有修改，要再請業主確認：`}</p>
          <ListChanges changes={changes} />
          {editedSinceSent(list) && editedHint && <p>{editedHint}</p>}
        </div>
      )}
    </section>
  )
}

export function ListChanges({ changes }: { changes: string[] }) {
  return (
    <ul className="need-changes">
      {changes.map((change) => (
        <li key={change}>{change}</li>
      ))}
    </ul>
  )
}

export function ClientListConfirmations<L>({ confirmations, version }: { confirmations: ListConfirmation<L>[]; version: (lines: L[]) => ReactNode }) {
  if (confirmations.length === 0) {
    return null
  }
  return (
    <details>
      <summary>業主確認紀錄（{confirmations.length}）</summary>
      {confirmations.map((confirmation) => (
        <section key={confirmation.version} className="card stack need-record">
          <p className="group__title">
            第 {confirmation.version} 版・{confirmation.confirmedBy} 於 {formatDateTime(confirmation.confirmedAt)} 確認
          </p>
          {version(confirmation.lines)}
        </section>
      ))}
    </details>
  )
}
