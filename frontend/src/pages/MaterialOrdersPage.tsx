import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { MaterialOrder, OpenMaterialOrder } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import { MaterialOrderExpenseBadge, MaterialOrderExpenseForm } from '../components/MaterialOrderExpense.tsx'
import OrderSelectionNote from '../components/OrderSelectionNote.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { todayInTaipei } from '../lib/format.ts'
import {
  materialOrderCanExpense,
  materialOrderCasePath,
  materialOrderUrgency,
  materialOrderUrgencyLabels,
  materialOrderVendors,
  materialOrderWarningLines,
  vendorBatchMessage,
  vendorDeliveryMessage,
  type MaterialOrderUrgency,
} from '../lib/materialOrders.ts'
import { formatDay } from '../lib/schedule.ts'
import { lineShareUrl } from '../lib/share.ts'

const urgencyOrder: MaterialOrderUrgency[] = ['overdue', 'late_for_crew', 'dated', 'undated']

const urgencyBadges: Record<MaterialOrderUrgency, string> = {
  overdue: 'badge--overdue',
  late_for_crew: 'badge--warning',
  dated: 'badge--requested',
  undated: 'badge--requested',
}

type RowProps = {
  order: OpenMaterialOrder
  latest: MaterialOrder
  today: string
  arrived: boolean
  busy: boolean
  onArrived: () => void
  onUndo: () => void
  onExpenseRecorded: (order: MaterialOrder) => void
}

function OpenOrderRow({ order, latest, today, arrived, busy, onArrived, onUndo, onExpenseRecorded }: RowProps) {
  const [expensing, setExpensing] = useState(false)
  const urgency = materialOrderUrgency(order)
  const details = [order.vendor, order.trade && `${order.trade}用`, order.note].filter(Boolean).join('・')
  return (
    <li className="group__item material-order stack">
      <Link className="material-order__case" to={materialOrderCasePath(order.caseId)}>
        {order.caseName} ›
      </Link>
      <div className="row">
        <span className="group__title">{order.item}</span>
        {arrived ? (
          <span className="badge badge--confirmed">今天到貨</span>
        ) : (
          <span className={`badge ${urgencyBadges[urgency]}`}>{order.expectedOn ? `預計 ${formatDay(order.expectedOn)}` : '到貨日未定'}</span>
        )}
      </div>
      {details && <span className="muted">{details}</span>}
      {!arrived &&
        materialOrderWarningLines(order, today).map((line) => (
          <span key={line} className="text-danger">
            {line}
          </span>
        ))}
      <OrderSelectionNote order={order} />
      <MaterialOrderExpenseBadge order={latest} />
      {expensing ? (
        <MaterialOrderExpenseForm
          order={latest}
          onCancel={() => setExpensing(false)}
          onRecorded={(recorded) => {
            setExpensing(false)
            onExpenseRecorded(recorded)
          }}
        />
      ) : (
        <div className="button-row material-order__actions">
          {arrived && materialOrderCanExpense(latest) && (
            <button type="button" className="button button--primary button--small" aria-label={`記成支出：${order.item}`} onClick={() => setExpensing(true)}>
              記成支出
            </button>
          )}
          {arrived ? (
            <button type="button" className="button button--secondary button--small" aria-label={`復原（改回未到）：${order.item}`} disabled={busy} onClick={onUndo}>
              復原（改回未到）
            </button>
          ) : (
            <>
              <button type="button" className="button button--primary button--small" aria-label={`已到貨：${order.item}`} disabled={busy} onClick={onArrived}>
                已到貨
              </button>
              <a
                className="button button--line button--small"
                href={lineShareUrl(vendorDeliveryMessage({ name: order.caseName, address: order.caseAddress }, order))}
                target="_blank"
                rel="noreferrer"
              >
                LINE 問廠商
              </a>
            </>
          )}
        </div>
      )}
    </li>
  )
}

function VendorChips({ orders, vendor, onPick }: { orders: OpenMaterialOrder[]; vendor: string; onPick: (vendor: string) => void }) {
  const vendors = materialOrderVendors(orders)
  if (vendors.length === 0 && !vendor) {
    return null
  }
  return (
    <div className="chip-row" role="group" aria-label="依廠商篩選">
      <button type="button" className={`chip-link${vendor ? '' : ' chip-link--active'}`} aria-pressed={!vendor} onClick={() => onPick('')}>
        全部 {orders.length}
      </button>
      {vendors.map((entry) => (
        <button
          key={entry.vendor}
          type="button"
          className={`chip-link${vendor === entry.vendor ? ' chip-link--active' : ''}`}
          aria-pressed={vendor === entry.vendor}
          onClick={() => onPick(vendor === entry.vendor ? '' : entry.vendor)}
        >
          {entry.vendor} {entry.count}
        </button>
      ))}
    </div>
  )
}

function MaterialOrdersPage() {
  const [orders, setOrders] = useState<OpenMaterialOrder[] | null>(null)
  const [arrivedIds, setArrivedIds] = useState<Set<number>>(new Set())
  const [latest, setLatest] = useState<Map<number, MaterialOrder>>(new Map())
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [params, setParams] = useSearchParams()
  const vendor = params.get('vendor') ?? ''
  const today = todayInTaipei()

  useEffect(() => {
    api
      .listOpenMaterialOrders()
      .then((data) => setOrders(data.orders))
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function pickVendor(next: string) {
    setParams(next ? { vendor: next } : {}, { replace: true })
  }

  function remember(order: MaterialOrder) {
    setLatest((current) => new Map(current).set(order.id, order))
  }

  async function toggle(order: OpenMaterialOrder, arrived: boolean) {
    setBusyId(order.id)
    try {
      remember(await (arrived ? api.markMaterialOrderArrived(order.id) : api.reopenMaterialOrder(order.id)))
      setArrivedIds((current) => {
        const next = new Set(current)
        if (arrived) {
          next.add(order.id)
        } else {
          next.delete(order.id)
        }
        return next
      })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusyId(null)
  }

  if (!orders) {
    return (
      <main className="page page--with-bar stack">
        <PageHeader title="材料未到貨" backTo="/" />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
        <AppNav />
      </main>
    )
  }

  const waiting = orders.filter((order) => !arrivedIds.has(order.id))
  const shown = vendor ? orders.filter((order) => order.vendor.trim() === vendor) : orders
  const vendorWaiting = shown.filter((order) => !arrivedIds.has(order.id))
  const caseCount = new Set(waiting.map((order) => order.caseId)).size
  return (
    <main className="page page--with-bar stack">
      <PageHeader title="材料未到貨" backTo="/" />
      {orders.length === 0 ? (
        <p className="hint">所有進行中案件的材料都到了。新的在案件「設計 → 選材」記下訂。</p>
      ) : (
        <>
          <p className="muted" role="status">
            {waiting.length === 0 ? '都標記到貨了' : `${caseCount} 個案件共 ${waiting.length} 項還沒到`}
          </p>
          <VendorChips orders={orders} vendor={vendor} onPick={pickVendor} />
          {vendor && vendorWaiting.length > 0 && (
            <a className="button button--line" href={lineShareUrl(vendorBatchMessage(vendor, vendorWaiting))} target="_blank" rel="noreferrer">
              LINE 一次問{vendor}（{vendorWaiting.length} 項）
            </a>
          )}
          {urgencyOrder.map((urgency) => {
            const group = shown.filter((order) => materialOrderUrgency(order) === urgency)
            return group.length > 0 ? (
              <section key={urgency} className="stack" aria-label={materialOrderUrgencyLabels[urgency]}>
                <h2 className="section-title">
                  {materialOrderUrgencyLabels[urgency]} <span className="muted">{group.length} 項</span>
                </h2>
                <ul className="group">
                  {group.map((order) => (
                    <OpenOrderRow
                      key={order.id}
                      order={order}
                      today={today}
                      arrived={arrivedIds.has(order.id)}
                      latest={latest.get(order.id) ?? order}
                      busy={busyId === order.id}
                      onExpenseRecorded={remember}
                      onArrived={() => void toggle(order, true)}
                      onUndo={() => void toggle(order, false)}
                    />
                  ))}
                </ul>
              </section>
            ) : null
          })}
        </>
      )}
      <ErrorText message={error} />
      <AppNav />
    </main>
  )
}

export default MaterialOrdersPage
