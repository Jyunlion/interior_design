import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ClientItemStatus, ShareClientItem } from '../../api/types.ts'
import { clientItemsAnchor, clientItemStatusLabels, quantityText } from '../../lib/clientItems.ts'
import { formatDay } from '../../lib/schedule.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { items: ShareClientItem[] }

function deadlineClass(item: ShareClientItem): string {
  if (item.overdue) {
    return 'text-danger'
  }
  return item.dueSoon ? 'text-warning' : 'muted'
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
    <li className="group__item client-item stack">
      <div className="row">
        <span className="group__title">
          {item.name}
          {quantityText(item.quantity)}
        </span>
        <span className={`badge ${delivered ? 'badge--confirmed' : item.status === 'bought' ? 'badge--requested' : 'badge--attention'}`}>
          {clientItemStatusLabels[item.status]}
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
        <div className="button-row">
          {item.status === 'pending' && (
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => void mark('bought')}>
              已買
            </button>
          )}
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void mark('delivered')}>
            已送到工地
          </button>
        </div>
      )}
      <ErrorText message={error} />
    </li>
  )
}

function ClientSuppliedItems({ token, items, onUpdated }: Props) {
  if (items.length === 0) {
    return null
  }
  const open = items.filter((item) => item.status !== 'delivered').length
  return (
    <section id={clientItemsAnchor} className="client-items stack" aria-labelledby="client-items-title">
      <h2 id="client-items-title">
        您自備的物品 {open > 0 && <span className="muted">還有 {open} 項沒送到</span>}
      </h2>
      <p className="muted">燈具、家電、衛浴等由您購買的物品，請在期限前送到工地，以免師傅等料停工。</p>
      <ul className="group">
        {items.map((item) => (
          <ClientItemRow key={item.id} token={token} item={item} onUpdated={onUpdated} />
        ))}
      </ul>
    </section>
  )
}

export default ClientSuppliedItems
