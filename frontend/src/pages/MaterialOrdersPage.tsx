import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { MaterialOrder, OpenMaterialOrder } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import AskVendorLink from '../components/AskVendorLink.tsx'
import { MaterialOrderExpenseBadge, MaterialOrderExpenseForm } from '../components/MaterialOrderExpense.tsx'
import MaterialOrderRow from '../components/MaterialOrderRow.tsx'
import OrderSelectionNote from '../components/OrderSelectionNote.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ArrivalDayButton from '../components/ArrivalDayButton.tsx'
import { useArrivalDay } from '../components/useArrivalDay.tsx'
import { useRowMenu } from '../components/useRowMenu.tsx'
import { todayInTaipei } from '../lib/format.ts'
import {
  groupMaterialOrders,
  materialOrderAlert,
  materialOrderCanExpense,
  materialOrderCasePath,
  materialOrderCrewDay,
  materialOrderDay,
  materialOrderUrgency,
  materialOrderUrgencyLabels,
  materialOrderVendors,
  needsVendorAnswer,
  vendorBatchMessage,
} from '../lib/materialOrders.ts'
import { formatDay } from '../lib/schedule.ts'
import { lineShareUrl } from '../lib/share.ts'

type RowProps = {
  order: OpenMaterialOrder
  today: string
  arrived: boolean
  busy: boolean
  open: boolean
  sameVendor: OpenMaterialOrder[]
  onToggle: () => void
  onArrived: () => void
  onUndo: () => void
  onPickVendor: () => void
  onChanged: (order: MaterialOrder) => void
}

function AskVendorAboutAll({ vendor, orders, className = '' }: { vendor: string; orders: OpenMaterialOrder[]; className?: string }) {
  return (
    <a className={`button ${className}`} href={lineShareUrl(vendorBatchMessage(vendor, orders))} target="_blank" rel="noreferrer">
      LINE 一次問{vendor}（{orders.length} 項）
    </a>
  )
}

function OpenOrderRow({ order, today, arrived, busy, open, sameVendor, onToggle, onArrived, onUndo, onPickVendor, onChanged }: RowProps) {
  const [expensing, setExpensing] = useState(false)
  const navigate = useNavigate()
  const vendor = order.vendor.trim()
  const alert = arrived ? '' : materialOrderAlert(order, today)
  const place = { name: order.caseName, address: order.caseAddress }
  const day = order.expectedOn || alert ? materialOrderDay(order, today) : materialOrderCrewDay(order)
  const dated = order.expectedOn !== ''
  const askNow = dated && needsVendorAnswer(materialOrderUrgency(order, today))
  const arrival = useArrivalDay({ order, today, onSaved: onChanged })
  const askAll = sameVendor.length > 1
  const { menu } = useRowMenu({
    subject: order.item,
    actions: [
      { label: '到案件修改', onSelect: () => void navigate(materialOrderCasePath(order.caseId)) },
      ...(askAll ? [{ label: `只看${vendor}`, onSelect: onPickVendor }] : []),
    ],
  })
  function startDating() {
    arrival.start()
    if (!open) {
      onToggle()
    }
  }

  return (
    <MaterialOrderRow
      title={order.item}
      meta={[!arrived && day, order.caseName, vendor].filter(Boolean).join('・')}
      alert={arrival.warns && open ? '' : alert}
      badge={arrived && <span className="badge badge--confirmed">今天到貨</span>}
      note={<OrderSelectionNote order={order} />}
      photoId={order.photoId}
      open={open || expensing}
      onToggle={onToggle}
      action={
        !arrived &&
        (askNow ? (
          <AskVendorLink order={order} place={place} beside />
        ) : (
          !dated && !(open && arrival.choosing) && <ArrivalDayButton order={order} main onStart={startDating} />
        ))
      }
    >
      <span className="muted">{[`${formatDay(order.orderedOn)}下訂`, order.trade && `${order.trade}用`, order.note].filter(Boolean).join('・')}</span>
      <MaterialOrderExpenseBadge order={order} />
      {expensing ? (
        <MaterialOrderExpenseForm
          order={order}
          onCancel={() => setExpensing(false)}
          onRecorded={(recorded) => {
            setExpensing(false)
            onChanged(recorded)
          }}
        />
      ) : arrived ? (
        <div className="card-foot">
          {materialOrderCanExpense(order) && (
            <button type="button" className="button button--primary button--small" aria-label={`記成支出：${order.item}`} onClick={() => setExpensing(true)}>
              記成支出
            </button>
          )}
          <button type="button" className="button button--secondary button--small" aria-label={`復原（改回未到）：${order.item}`} disabled={busy} onClick={onUndo}>
            復原（改回未到）
          </button>
        </div>
      ) : (
        <>
          {arrival.panel}
          <div className="card-foot">
            <button type="button" className="button button--primary button--small" aria-label={`已到貨：${order.item}`} disabled={busy} onClick={onArrived}>
              已到貨
            </button>
            {dated && !arrival.choosing && <ArrivalDayButton order={order} onStart={startDating} />}
            {!askNow && <AskVendorLink order={order} place={place} />}
            {menu}
            {askAll && <AskVendorAboutAll vendor={vendor} orders={sameVendor} className="button--secondary button--small" />}
          </div>
        </>
      )}
    </MaterialOrderRow>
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
  const [openIds, setOpenIds] = useState<Set<number>>(new Set())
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

  function toggleOpen(id: number) {
    setOpenIds((current) => new Set(current.has(id) ? [...current].filter((other) => other !== id) : [...current, id]))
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

  const now = (order: OpenMaterialOrder): OpenMaterialOrder => ({ ...order, ...latest.get(order.id) })
  const waiting = orders.map(now).filter((order) => !arrivedIds.has(order.id))
  const shown = vendor ? orders.filter((order) => order.vendor.trim() === vendor) : orders
  const vendorWaiting = shown.map(now).filter((order) => !arrivedIds.has(order.id))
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
          {vendor && vendorWaiting.length > 1 && <AskVendorAboutAll vendor={vendor} orders={vendorWaiting} className="button--line" />}
          {groupMaterialOrders(shown, today).map(({ urgency, orders: listed }) => {
            const group = listed.map(now)
            const open = group.filter((order) => !arrivedIds.has(order.id) && materialOrderUrgency(order, today) === urgency).length
            return (
              <section key={urgency} className="stack" aria-label={materialOrderUrgencyLabels[urgency]}>
                <h2 className="section-title">
                  {materialOrderUrgencyLabels[urgency]} {open > 0 && <span className="muted">{open} 項</span>}
                </h2>
                <ul className="group">
                  {group.map((order) => (
                    <OpenOrderRow
                      key={order.id}
                      order={order}
                      today={today}
                      arrived={arrivedIds.has(order.id)}
                      busy={busyId === order.id}
                      open={openIds.has(order.id)}
                      sameVendor={vendor ? [] : waiting.filter((other) => other.vendor.trim() !== '' && other.vendor.trim() === order.vendor.trim())}
                      onToggle={() => toggleOpen(order.id)}
                      onPickVendor={() => pickVendor(order.vendor.trim())}
                      onChanged={remember}
                      onArrived={() => void toggle(order, true)}
                      onUndo={() => void toggle(order, false)}
                    />
                  ))}
                </ul>
              </section>
            )
          })}
        </>
      )}
      <ErrorText message={error} />
      <AppNav />
    </main>
  )
}

export default MaterialOrdersPage
