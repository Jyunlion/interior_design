import { useState } from 'react'
import type { ClientItemStatus, ShareClientItem } from '../../api/types.ts'
import { clientItemAnchor, clientItemStatusLabels } from '../../lib/clientItems.ts'
import ErrorText from '../ErrorText.tsx'
import ShareFold from './ShareFold.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'
import { clientItemsAnchor } from '../../lib/casePlaces.ts'
import { quantityText } from '../../lib/format.ts'

type Props = UpdateProps & { items: ShareClientItem[]; accepted?: boolean }

function deadlineClass(item: ShareClientItem): string {
  return item.overdue || item.dueSoon ? 'text-warning' : 'muted'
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
      onUpdated(await shareApi.markClientItem(token, item.id, status))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const delivered = item.status === 'delivered'
  return (
    <li id={clientItemAnchor(item.id)} className={`group__item client-item stack${delivered ? ' client-item--delivered' : ''}`}>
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
          {item.overdue ? '請儘快送到工地' : `請於 ${formatDay(item.neededBy)}前送到工地`}
          {item.trade && `（${item.trade}進場要用）`}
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

function ClientSuppliedItems({ token, items: all, accepted = false, onUpdated }: Props) {
  const items = all.filter((item) => !item.sizeOnly)
  if (items.length === 0) {
    return null
  }
  const open = items.filter((item) => item.status !== 'delivered').length
  return (
    <ShareFold id={clientItemsAnchor} title="您自備的物品" meta={open > 0 ? `還有 ${open} 項沒送到` : '都送到了'} className="client-items">
      {!accepted && <p className="muted">請在期限前送到工地，以免師傅等料停工。</p>}
      <ul className="group">
        {stableOrder(items).map((item) => (
          <ClientItemRow key={item.id} token={token} item={item} onUpdated={onUpdated} />
        ))}
      </ul>
    </ShareFold>
  )
}

export default ClientSuppliedItems
