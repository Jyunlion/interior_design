import type { ReactNode } from 'react'
import type { LinkState, ListConfirmation } from '../api/types.ts'
import { type Decided, listStatus, type SharedListState } from '../lib/clientList.ts'
import { formatNearDateTime } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import StatusBadge from './StatusBadge.tsx'

type StatusProps = { list: SharedListState; decided?: Decided; summary: ReactNode; opened?: LinkState; children?: ReactNode }

export function ClientListStatus({ list, decided, summary, opened, children }: StatusProps) {
  const [latest] = list.confirmations
  const { status, label } = listStatus(list, decided)
  return (
    <section className="stack" aria-label="確認狀態">
      <p className="row need-status">
        <StatusBadge status={status} label={label} />
        {status === 'sent' && <span className="muted">{openedLabel(opened)}</span>}
        {!list.awaiting && latest && (
          <span className="muted">
            第 {latest.version} 版，{latest.confirmedBy} 於 {formatNearDateTime(latest.confirmedAt)} 確認
          </span>
        )}
      </p>
      {summary && <p className="muted">{summary}</p>}
      {children}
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
            第 {confirmation.version} 版・{confirmation.confirmedBy} 於 {formatNearDateTime(confirmation.confirmedAt)} 確認
          </p>
          {version(confirmation.lines)}
        </section>
      ))}
    </details>
  )
}
