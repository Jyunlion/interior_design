import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ClientItemStatus, ShareClientItem } from '../../api/types.ts'
import { clientItemsAnchor, clientItemStatusLabels, quantityText } from '../../lib/clientItems.ts'
import { formatDay } from '../../lib/schedule.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { items: ShareClientItem[]; accepted?: boolean }

function deadlineClass(item: ShareClientItem): string {
  if (item.overdue) {
    return 'text-danger'
  }
  return item.dueSoon ? 'text-warning' : 'muted'
}

function stableOrder(items: ShareClientItem[]): ShareClientItem[] {
  return [...items].sort((a, b) => (a.neededBy || '9999-12-31').localeCompare(b.neededBy || '9999-12-31') || a.id - b.id)
}

function ClientItemRow({ token, item, onUpdated }: UpdateProps & { item: ShareClientItem }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function mark(status: ClientItemStatus) {
    setBusy(true)
    try {
      onUpdated(await api.markClientItem(token, item.id, status))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const delivered = item.status === 'delivered'
  return (
    <li className={`group__item client-item stack${delivered ? ' client-item--delivered' : ''}`}>
      <div className="row">
        <span className="group__title">
          {item.name}
          {quantityText(item.quantity)}
        </span>
        <span className={`badge ${delivered ? 'badge--confirmed' : item.status === 'bought' ? 'badge--requested' : 'badge--attention'}`}>
          {delivered ? '✓ 已送到' : clientItemStatusLabels[item.status]}
        </span>
      </div>
      {item.specNote && <span>規格提醒：{item.specNote}</span>}
      {!delivered && item.neededBy && (
        <span className={deadlineClass(item)}>
          請於 {formatDay(item.neededBy)}前送到工地{item.trade && `（${item.trade}進場要用）`}
          {item.overdue && '・已過期限'}
        </span>
      )}
      {!delivered && !item.neededBy && item.trade && <span className="muted">{item.trade}進場要用</span>}
      {!delivered && (
        <>
          <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void mark(item.status === 'pending' ? 'bought' : 'delivered')}>
            {item.status === 'pending' ? '我買好了' : '已送到工地'}
          </button>
          {item.status === 'pending' && (
            <button type="button" className="button button--quiet client-item__skip" disabled={busy} onClick={() => void mark('delivered')}>
              已直接送到工地
            </button>
          )}
        </>
      )}
      <ErrorText message={error} />
    </li>
  )
}

function ClientSuppliedItems({ token, items, accepted = false, onUpdated }: Props) {
  if (items.length === 0) {
    return null
  }
  const open = items.filter((item) => item.status !== 'delivered').length
  return (
    <section id={clientItemsAnchor} className="client-items stack" aria-labelledby="client-items-title">
      <h2 id="client-items-title">
        您自備的物品 {open > 0 && <span className="muted">還有 {open} 項沒送到</span>}
      </h2>
      {!accepted && <p className="muted">請在期限前送到工地，以免師傅等料停工。</p>}
      <ul className="group">
        {stableOrder(items).map((item) => (
          <ClientItemRow key={item.id} token={token} item={item} onUpdated={onUpdated} />
        ))}
      </ul>
    </section>
  )
}

export default ClientSuppliedItems
