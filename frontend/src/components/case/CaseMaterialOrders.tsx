import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import type { Case, CaseMaterialOrders as CaseMaterialOrdersData, MaterialOrder, MaterialOrderInput } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { materialOrderFrom } from '../../lib/materials.ts'
import { materialOrderAlert, materialOrderArrived, materialOrderCanExpense, materialOrderDay, materialOrderToInput, maxMaterialOrderItem, selectionOrderItem } from '../../lib/materialOrders.ts'
import { glideTo } from '../../lib/reveal.ts'
import { ordersToSend, vendorOrderMessage, type VendorGroup } from '../../lib/selectionOrders.ts'
import { orderableSelections } from '../../lib/selections.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import AskVendorLink from '../AskVendorLink.tsx'
import DesignIcon from '../DesignIcon.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import MaterialOrderRow from '../MaterialOrderRow.tsx'
import OrderSelectionNote from '../OrderSelectionNote.tsx'
import { MaterialOrderExpenseBadge, MaterialOrderExpenseForm } from '../MaterialOrderExpense.tsx'
import { type RowKey, useRowEditors } from '../../lib/useRowEditors.ts'
import RowEditor from '../RowEditor.tsx'
import ArrivalDayButton from '../ArrivalDayButton.tsx'
import { useArrivalDay } from '../useArrivalDay.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { useVendorAsk } from '../useVendorAsk.tsx'
import VendorAskedNote from '../VendorAskedNote.tsx'
import { waitsForVendor } from '../../lib/vendorAsks.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import LookupNote from '../LookupNote.tsx'
import '../../styles/selection-orders.css'
import { casePageApi } from '../../api/casePage.ts'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'
import { materialOrdersAnchor } from '../../lib/casePlaces.ts'

type Trades = CaseMaterialOrdersData['trades']

function emptyInput(today: string): MaterialOrderInput {
  return { item: '', vendor: '', note: '', trade: '', orderedOn: today, expectedOn: '', selectionId: null }
}

type FormProps = {
  caseId: number
  initial: MaterialOrderInput
  isNew?: boolean
  trades: Trades
  onSave: (input: MaterialOrderInput) => Promise<boolean>
  onDelete?: () => Promise<unknown>
  onCancel: () => void
}

function MaterialOrderForm({ caseId, initial, isNew = false, trades, onSave, onDelete, onCancel }: FormProps) {
  const [opened] = useState(initial)
  const [input, setInput] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [picking, setPicking] = useState(false)
  const listId = useId()
  const form = useRef<HTMLFormElement>(null)
  const selectionsInfo = useLoaded(`selections:${caseId}`, () => casePageApi.listSelections(caseId))
  const selections = orderableSelections(selectionsInfo.value ?? [], opened.selectionId)

  function set<K extends keyof MaterialOrderInput>(key: K, value: MaterialOrderInput[K]) {
    setInput((current) => ({ ...current, [key]: value }))
  }

  function fillFromSelection(id: string) {
    const selection = selections.find((s) => String(s.id) === id)
    if (!selection) {
      set('selectionId', null)
      return
    }
    setInput((current) => ({ ...current, selectionId: selection.id, item: selectionOrderItem(selection), note: current.note || selection.location }))
  }

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSave(input)
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: differs(input, opened), what: `下訂 ${input.item.trim()}`.trim(), save: async () => input.item.trim() !== '' && input.orderedOn !== '' && !busy && store(), undo: isNew ? undefined : () => onSave(opened), element: form })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  async function remove() {
    setBusy(true)
    await onDelete?.()
    setBusy(false)
  }

  return (
    <>
      <form ref={form} className="material-order-form stack" onSubmit={handleSubmit}>
        <LookupNote need={selectionsInfo} loading="正在載入這案的選材…" failed="選材沒載入，還不能從選材帶入。" />
        {selections.length > 0 && (
          <label className="field">
            <span>{isNew ? '從已確認選材帶入（選填）' : '對應的選材（選填，換了會改品項）'}</span>
            <select className="input" value={input.selectionId ?? ''} onChange={(e) => fillFromSelection(e.target.value)}>
              <option value="">{isNew ? '選一項選材…' : '沒有對應'}</option>
              {selections.map((s) => (
                <option key={s.id} value={s.id}>
                  {[s.location, s.item, s.spec].filter(Boolean).join('・')}
                </option>
              ))}
            </select>
          </label>
        )}
        {isNew && (
          <button type="button" className="button button--secondary" onClick={() => setPicking(true)}>
            從材料庫帶入
          </button>
        )}
        <label className="field">
          <span>品項</span>
          <input className="input" value={input.item} maxLength={maxMaterialOrderItem} required placeholder="例：60x60 霧面灰地磚" onChange={(e) => set('item', e.target.value)} />
        </label>
        <label className="field">
          <span>廠商（選填）</span>
          <input className="input" value={input.vendor} maxLength={50} placeholder="例：大同建材" onChange={(e) => set('vendor', e.target.value)} />
        </label>
        <label className="field">
          <span>數量／備註（選填）</span>
          <input className="input" value={input.note} maxLength={200} placeholder="例：40 箱、客浴" onChange={(e) => set('note', e.target.value)} />
        </label>
        <label className="field">
          <span>給哪個工種用（選填，用來比對進場日）</span>
          <input className="input" list={`${listId}-trades`} value={input.trade} maxLength={30} placeholder="例：泥作" onChange={(e) => set('trade', e.target.value)} />
          <datalist id={`${listId}-trades`}>
            {trades.map((t) => (
              <option key={t.trade} value={t.trade} />
            ))}
          </datalist>
        </label>
        {trades.length > 0 && (
          <div className="chip-row" role="group" aria-label="工種快選">
            {trades.map((t) => (
              <button
                key={t.trade}
                type="button"
                className={`chip-link${input.trade === t.trade ? ' chip-link--active' : ''}`}
                aria-pressed={input.trade === t.trade}
                onClick={() => set('trade', input.trade === t.trade ? '' : t.trade)}
              >
                {t.trade}
              </button>
            ))}
          </div>
        )}
        <label className="field">
          <span>下訂日</span>
          <input className="input" type="date" value={input.orderedOn} required onChange={(e) => set('orderedOn', e.target.value)} />
        </label>
        <label className="field">
          <span>預計到貨日（選填）</span>
          <input className="input" type="date" value={input.expectedOn} min={input.orderedOn || undefined} onChange={(e) => set('expectedOn', e.target.value)} />
        </label>
        <p className="hint">晚於進場日或逾期沒到，首頁會提醒。</p>
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={busy} onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="button button--primary" disabled={busy}>
            儲存
          </button>
        </div>
        {onDelete &&
          (confirmingDelete ? (
            <button type="button" className="button button--danger-text button--small" disabled={busy} onClick={() => void remove()}>
              確定刪除「{opened.item}」
            </button>
          ) : (
            <button type="button" className="button button--danger-text button--small" onClick={() => setConfirmingDelete(true)}>
              刪除
            </button>
          ))}
      </form>
      {picking && <MaterialPicker onPick={(material) => setInput((current) => materialOrderFrom(current, material))} onClose={() => setPicking(false)} />}
    </>
  )
}

type RowProps = {
  caseData: Case
  order: MaterialOrder
  today: string
  busy: boolean
  open: boolean
  expensing: boolean
  onToggle: () => void
  onArrived: () => void
  onReopen: () => void
  onEdit: () => void
  onExpense: (open: boolean) => void
  onExpenseRecorded: () => void
  onSaved: (order: MaterialOrder) => void
}

function OrderRow({ caseData, order, today, busy, open, expensing, onToggle, onArrived, onReopen, onEdit, onExpense, onExpenseRecorded, onSaved }: RowProps) {
  const arrived = materialOrderArrived(order)
  const alert = materialOrderAlert(order, today)
  const canExpense = materialOrderCanExpense(order)
  const dated = order.expectedOn !== ''
  const arrival = useArrivalDay({ order, today, onSaved })
  const asking = useVendorAsk({ today, onSaved: (orders) => orders.forEach(onSaved) })
  const askNow = Boolean(alert) && dated && !waitsForVendor(order, today)
  const onAsked = () => asking.ask([order])
  const { menu } = useRowMenu({
    subject: order.item,
    actions: [{ label: '編輯', onSelect: onEdit }, ...asking.forget(order), ...(arrived ? [{ label: '改回未到', disabled: busy, onSelect: onReopen }] : [])],
  })
  function startDating() {
    arrival.start()
    if (!open) {
      onToggle()
    }
  }

  function mainAction() {
    if (arrived) {
      return canExpense && recordExpense
    }
    if (!dated) {
      return !(open && arrival.choosing) && <ArrivalDayButton order={order} main onStart={startDating} />
    }
    return askNow && <AskVendorLink order={order} place={caseData} beside onAsked={onAsked} />
  }

  const recordExpense = (
    <button type="button" className="button button--secondary button--small" aria-label={`記成支出：${order.item}`} onClick={() => onExpense(true)}>
      記成支出
    </button>
  )
  return (
    <MaterialOrderRow
      title={order.item}
      meta={[materialOrderDay(order, today), order.vendor, order.note].filter(Boolean).join('・')}
      alert={arrival.warns && open ? '' : alert}
      badge={arrived && <span className="badge badge--confirmed">已到貨</span>}
      note={
        <>
          <VendorAskedNote order={order} today={today} />
          <OrderSelectionNote order={order} />
          <MaterialOrderExpenseBadge order={order} />
        </>
      }
      open={open || expensing}
      onToggle={onToggle}
      action={!expensing && mainAction()}
      below={asking.notice}
    >
      <span className="muted">{[`${formatDay(order.orderedOn)}下訂`, order.trade && `${order.trade}用`].filter(Boolean).join('・')}</span>
      {expensing ? (
        <MaterialOrderExpenseForm order={order} onRecorded={onExpenseRecorded} onCancel={() => onExpense(false)} />
      ) : (
        <>
          {!arrived && arrival.panel}
          <div className="card-foot">
            {!arrived && (
              <button type="button" className="button button--primary button--small" aria-label={`已到貨：${order.item}`} disabled={busy} onClick={onArrived}>
                已到貨
              </button>
            )}
            {!arrived && dated && !arrival.choosing && <ArrivalDayButton order={order} onStart={startDating} />}
            {!arrived && !askNow && <AskVendorLink order={order} place={caseData} onAsked={onAsked} />}
            {menu}
          </div>
        </>
      )}
    </MaterialOrderRow>
  )
}

function VendorSend({ groups, address }: { groups: VendorGroup<MaterialOrder>[]; address: string }) {
  return (
    <div className="notice stack" role="group" aria-label="傳給廠商下訂">
      <strong>今天建的下訂，傳給廠商</strong>
      <ul className="vendor-send">
        {groups.map(({ vendor, orders }) => (
          <li key={vendor} className="row">
            <span>
              {vendor || '沒填廠商'} <span className="muted">{orders.length} 項</span>
            </span>
            <LineShareLink className="button button--line button--small" label={`LINE 下訂：${vendor || '沒填廠商'}`} message={vendorOrderMessage(vendor, orders, address)}>
              LINE 下訂
            </LineShareLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Props = { caseData: Case; refresh?: number; onLoaded?: (orders: MaterialOrder[]) => void; onChanged: () => void }

function CaseMaterialOrders({ caseData, refresh = 0, onLoaded, onChanged }: Props) {
  const [data, setData] = useState<CaseMaterialOrdersData | null>(null)
  const rows = useRowEditors()
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [opened, setOpened] = useState<number[]>([])
  const [expensing, setExpensing] = useState<number[]>([])
  const today = todayInTaipei()
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${materialOrdersAnchor}`
  const loaded = data !== null

  useEffect(() => {
    if (targeted && loaded) {
      glideTo(section.current, { block: 'start' })
    }
  }, [targeted, loaded])

  const { load } = useFreshLoad(
    `${caseData.id}:${refresh}`,
    () => casePageApi.listMaterialOrders(caseData.id),
    (next) => {
      setData(next)
      onLoaded?.(next.orders)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  const stopExpensing = (id: number) => setExpensing((current) => current.filter((other) => other !== id))

  async function run(action: () => Promise<unknown>, row?: RowKey): Promise<boolean> {
    try {
      await action()
      if (row !== undefined) {
        rows.close(row)
      }
      setError('')
      load()
      onChanged()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function toggleArrival(order: MaterialOrder, action: () => Promise<unknown>) {
    setBusyId(order.id)
    await run(action)
    setBusyId(null)
  }

  if (!data) {
    return <ErrorText message={error} />
  }
  const open = data.orders.filter((order) => !materialOrderArrived(order))
  const adding = rows.isOpen('new')
  const toSend = ordersToSend(data.orders, today)
  return (
    <section ref={section} id={materialOrdersAnchor} className="material-orders stack" aria-labelledby="material-orders-heading">
      <div className="row">
        <h2 id="material-orders-heading" className="section-title section-title--icon">
          <DesignIcon shape="orders" />
          材料下訂{open.length > 0 && <span className="muted"> {open.length} 項未到</span>}
        </h2>
        {!adding && (
          <button type="button" className="button button--quiet button--small" onClick={() => rows.open('new')}>
            ＋ 新增下訂
          </button>
        )}
      </div>
      {toSend.length > 0 && <VendorSend groups={toSend} address={caseData.address} />}
      <RowEditor rows={rows} row="new">
        <MaterialOrderForm
          caseId={caseData.id}
          initial={emptyInput(today)}
          isNew
          trades={data.trades}
          onSave={(input) => run(() => selectionsApi.createMaterialOrder(caseData.id, input), 'new')}
          onCancel={() => rows.close('new')}
        />
      </RowEditor>
      {data.orders.length > 0 && (
        <ul className="group">
          {data.orders.map((order) =>
            rows.isOpen(order.id) ? (
              <li key={order.id} className="group__item">
                <RowEditor rows={rows} row={order.id}>
                  <MaterialOrderForm
                    caseId={caseData.id}
                    initial={materialOrderToInput(order)}
                    trades={data.trades}
                    onSave={(input) => run(() => selectionsApi.updateMaterialOrder(order.id, input), order.id)}
                    onDelete={() => run(() => selectionsApi.deleteMaterialOrder(order.id), order.id)}
                    onCancel={() => rows.close(order.id)}
                  />
                </RowEditor>
              </li>
            ) : (
              <OrderRow
                key={order.id}
                caseData={caseData}
                order={order}
                today={today}
                busy={busyId === order.id}
                open={opened.includes(order.id)}
                onToggle={() => setOpened(opened.includes(order.id) ? opened.filter((other) => other !== order.id) : [...opened, order.id])}
                expensing={expensing.includes(order.id)}
                onExpense={(open) => (open ? setExpensing([...expensing, order.id]) : stopExpensing(order.id))}
                onExpenseRecorded={() => {
                  stopExpensing(order.id)
                  load()
                  onChanged()
                }}
                onArrived={() => void toggleArrival(order, () => selectionsApi.markMaterialOrderArrived(order.id))}
                onReopen={() => void toggleArrival(order, () => selectionsApi.reopenMaterialOrder(order.id))}
                onSaved={(saved) => {
                  setData((current) => current && { ...current, orders: current.orders.map((other) => (other.id === saved.id ? saved : other)) })
                  onChanged()
                }}
                onEdit={() => rows.open(order.id)}
              />
            ),
          )}
        </ul>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default CaseMaterialOrders
