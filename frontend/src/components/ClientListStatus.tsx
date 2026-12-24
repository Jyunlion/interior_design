import type { ReactNode } from 'react'
import type { LinkOpen, ListAsk, ListConfirmation } from '../api/types.ts'
import { editedSinceSent, listStatus, type SharedListState } from '../lib/clientList.ts'
import { formatNearDateTime } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import StatusBadge from './StatusBadge.tsx'

type AskedProps = { ask: ListAsk<unknown>; asked: string[] }

function AskedNotice({ ask, asked }: AskedProps) {
  return (
    <section className="notice notice--warning need-notice" aria-label="業主請你修改">
      <p>
        <strong>{ask.askedBy} 請你修改，還沒確認</strong>
        <span className="muted">（{formatNearDateTime(ask.askedAt)}）</span>
      </p>
      {ask.message && <p className="pre-wrap">{ask.message}</p>}
      {asked.length > 0 && <ListChanges changes={asked} />}
      <p>改好按「傳給業主」，業主會看到改了哪裡，再重新確認。</p>
    </section>
  )
}

type StatusProps = { asked?: string[]; list: SharedListState; summary: string; changes: string[]; editedHint?: string; opened?: LinkOpen }

export function ClientListStatus({ list, summary, asked = [], changes, editedHint, opened }: StatusProps) {
  const [latest] = list.confirmations
  const { status, label } = listStatus(list)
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
      {list.ask && !list.ask.answered && <AskedNotice ask={list.ask} asked={asked} />}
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
            第 {confirmation.version} 版・{confirmation.confirmedBy} 於 {formatNearDateTime(confirmation.confirmedAt)} 確認
          </p>
          {version(confirmation.lines)}
        </section>
      ))}
    </details>
  )
}
