import { useEffect, useId, useState } from 'react'
import type { SelectionOrders, SelectionToOrder } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { defaultChoice, groupByVendor, maxLeadDays, orderDay, parseLeadDays, submitLabel, vendorNames, type OrderChoice } from '../../lib/selectionOrders.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import '../../styles/selection-orders.css'
import { casePageApi } from '../../api/casePage.ts'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'
import { selectionOrdersAnchor } from '../../lib/casePlaces.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Edit = { choice?: OrderChoice; vendor?: string; note?: string }

function LeadDaysForm({ selection, vendor, onSaved }: { selection: SelectionToOrder; vendor: string; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [days, setDays] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useFieldError<'days'>()

  async function store(): Promise<boolean> {
    const leadDays = parseLeadDays(days)
    if (leadDays === null) {
      field.fail('days', `請填 1 到 ${maxLeadDays} 天`)
      return false
    }
    setBusy(true)
    try {
      await selectionsApi.setSelectionLeadDays(selection.selectionId, { leadDays, vendor })
      onSaved()
      return true
    } catch (failure) {
      field.fail('days', errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: days, what: `${selectionTitle(selection)}的交期`, save: store })

  if (!open) {
    return (
      <p className="selection-order__lead">
        <span className="text-warning">沒填交期，算不出最晚哪天要訂</span>
        <button type="button" className="button button--quiet button--small" aria-label={`填交期：${selectionTitle(selection)}`} onClick={() => setOpen(true)}>
          填交期
        </button>
      </p>
    )
  }
  return (
    <form ref={form} className="selection-order__lead-form" onSubmit={submit} noValidate>
      <label className="field">
        <span>平常訂了幾天會到（會記在材料庫）</span>
        <input
          className="input"
          inputMode="numeric"
          maxLength={3}
          placeholder="例：14"
          value={days}
          {...field.control('days')}
          onChange={(event) => {
            setDays(event.target.value)
            field.clear('days')
          }}
        />
      </label>
      <button type="submit" className="button button--secondary" disabled={busy}>
        存交期
      </button>
      <ErrorText id={field.errorId('days')} message={field.message('days')} />
    </form>
  )
}

type RowProps = {
  selection: SelectionToOrder
  choice: OrderChoice
  vendor: string
  note: string
  vendorList: string
  onEdit: (edit: Edit) => void
  onLeadDaysSaved: () => void
}

function OrderRow({ selection, choice, vendor, note, vendorList, onEdit, onLeadDaysSaved }: RowProps) {
  const title = selectionTitle(selection)
  const day = orderDay(selection, todayInTaipei())
  const unticked = [
    { key: 'crew', label: '師傅自備' },
    { key: 'later', label: '之後再訂' },
  ] as const
  return (
    <li className="group__item selection-order">
      <label className="checkbox selection-order__pick">
        <input type="checkbox" checked={choice === 'order'} onChange={(event) => onEdit({ choice: event.target.checked ? 'order' : 'crew' })} />
        <span className="selection-order__text">
          <strong>{title}</strong>
          <span>{selection.spec}</span>
          <span className={day.urgent ? 'text-danger' : 'muted'}>{day.text}</span>
          {selection.changing && <span className="text-warning">業主想換這一項，選定再訂</span>}
          {selection.priceUnsigned && <span className="text-warning">價差還沒簽，簽好再訂比較保險</span>}
          {selection.previouslyItem && <span className="text-warning">這項訂過「{selection.previouslyItem}」，先跟廠商改單</span>}
        </span>
      </label>
      {selection.crewStartsOn && !selection.orderBy && choice !== 'crew' && <LeadDaysForm selection={selection} vendor={vendor} onSaved={onLeadDaysSaved} />}
      {choice === 'order' ? (
        <div className="selection-order__fields">
          {!selection.vendor && (
            <label className="field">
              <span>廠商（選填）</span>
              <input className="input" list={vendorList} maxLength={50} value={vendor} aria-label={`廠商：${title}`} onChange={(event) => onEdit({ vendor: event.target.value })} />
            </label>
          )}
          <label className="field">
            <span>數量／備註（選填）</span>
            <input className="input" maxLength={200} value={note} aria-label={`數量／備註：${title}`} onChange={(event) => onEdit({ note: event.target.value })} />
          </label>
        </div>
      ) : (
        <div className="selection-order__unticked" role="group" aria-label={`不訂的原因：${title}`}>
          {unticked.map(({ key, label }) => (
            <button key={key} type="button" className={`chip-link${choice === key ? ' chip-link--active' : ''}`} aria-pressed={choice === key} onClick={() => onEdit({ choice: key })}>
              {label}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}

function CrewSupplied({ selections, busy, onUndo }: { selections: SelectionToOrder[]; busy: boolean; onUndo: (id: number) => void }) {
  return (
    <details className="selection-orders__crew">
      <summary>師傅自備 {selections.length} 項</summary>
      <ul className="selection-list">
        {selections.map((selection) => (
          <li key={selection.selectionId} className="row">
            <span>
              {selectionTitle(selection)} <span className="muted">{selection.spec}</span>
            </span>
            <button type="button" className="button button--quiet button--small" aria-label={`改成要訂：${selectionTitle(selection)}`} disabled={busy} onClick={() => onUndo(selection.selectionId)}>
              改成要訂
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}

type Props = { caseId: number; refresh: number; open: boolean; onClose: () => void; onLoaded?: (data: SelectionOrders) => void; onChanged: (ordered: boolean) => void }

function SelectionsToOrder({ caseId, refresh, open, onClose, onLoaded, onChanged }: Props) {
  const [data, setData] = useState<SelectionOrders | null>(null)
  const [edits, setEdits] = useState<Record<number, Edit>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const vendorList = useId()
  const { form: section } = useKeepTyping<HTMLElement>({ value: edits, what: '選材下訂的內容' })
  const shown = open && data !== null

  const { load } = useFreshLoad(
    `${caseId}:${refresh}`,
    () => casePageApi.listSelectionOrders(caseId),
    (next) => {
      const listed = Array.isArray(next?.toOrder) && Array.isArray(next.crewSupplied) ? next : { toOrder: [], crewSupplied: [] }
      setData(listed)
      onLoaded?.(listed)
    },
    (failure) => setError(errorMessage(failure)),
  )

  useEffect(() => (shown && section.current ? revealWhenSettled(section.current) : undefined), [section, shown])

  if (!data || !open) {
    return <ErrorText message={error} />
  }
  const { toOrder, crewSupplied } = data
  if (toOrder.length === 0 && crewSupplied.length === 0) {
    return null
  }

  const choiceOf = (selection: SelectionToOrder) => edits[selection.selectionId]?.choice ?? defaultChoice(selection)
  const vendorOf = (selection: SelectionToOrder) => selection.vendor || (edits[selection.selectionId]?.vendor ?? '')
  const noteOf = (selection: SelectionToOrder) => edits[selection.selectionId]?.note ?? selection.location
  const picked = toOrder.filter((selection) => choiceOf(selection) === 'order')
  const crew = toOrder.filter((selection) => choiceOf(selection) === 'crew')

  async function run(action: () => Promise<unknown>, ordered: boolean) {
    setBusy(true)
    try {
      await action()
      setError('')
      if (ordered) {
        setEdits({})
      }
      onChanged(ordered)
    } catch (failure) {
      setError(errorMessage(failure))
    }
    load()
    setBusy(false)
  }

  function create() {
    const orders = picked.map((selection) => ({ selectionId: selection.selectionId, vendor: vendorOf(selection), note: noteOf(selection) }))
    void run(() => selectionsApi.createSelectionOrders(caseId, { orders, crewSupplied: crew.map((selection) => selection.selectionId) }), orders.length > 0)
  }

  return (
    <section ref={section} id={selectionOrdersAnchor} className="card stack selection-orders" aria-label="選材下訂">
      <div className="row">
        <h2 className="section-title">{toOrder.length > 0 ? `還沒下訂 ${toOrder.length} 項` : '選材下訂'}</h2>
        <button type="button" className="button button--quiet button--small" onClick={onClose}>
          收起
        </button>
      </div>
      {toOrder.length > 0 && (
        <>
          <datalist id={vendorList}>
            {vendorNames(toOrder).map((vendor) => (
              <option key={vendor} value={vendor} />
            ))}
          </datalist>
          {groupByVendor(toOrder).map((group) => (
            <div key={group.vendor} className="selection-orders__group">
              <h3>{group.vendor || '還不知道廠商'}</h3>
              <ul className="group" aria-label={group.vendor || '還不知道廠商'}>
                {group.orders.map((selection) => (
                  <OrderRow
                    key={selection.selectionId}
                    selection={selection}
                    choice={choiceOf(selection)}
                    vendor={vendorOf(selection)}
                    note={noteOf(selection)}
                    vendorList={vendorList}
                    onEdit={(edit) => setEdits((current) => ({ ...current, [selection.selectionId]: { ...current[selection.selectionId], ...edit } }))}
                    onLeadDaysSaved={load}
                  />
                ))}
              </ul>
            </div>
          ))}
          <button type="button" className="button button--primary button--block" disabled={busy || picked.length + crew.length === 0} onClick={create}>
            {submitLabel(picked.length, crew.length)}
          </button>
        </>
      )}
      {crewSupplied.length > 0 && <CrewSupplied selections={crewSupplied} busy={busy} onUndo={(id) => void run(() => selectionsApi.setSelectionsCrewSupplied(caseId, [id], false), false)} />}
      <ErrorText message={error} />
    </section>
  )
}

export default SelectionsToOrder
