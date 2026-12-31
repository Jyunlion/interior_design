import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router'
import type { Case, CaseClientItems as CaseClientItemsData, ClientItem, ClientItemInput, ClientItemStatus } from '../../api/types.ts'
import { clientItemAnchor, clientItemDeadlineText, clientItemDueSoon, clientItemsDueSummary, clientItemOverdue, clientItemsReminder, clientItemStatusLabels, suggestedLeadDays, suggestedNeededBy } from '../../lib/clientItems.ts'
import { formatShortDateTime, todayInTaipei, quantityText } from '../../lib/format.ts'
import { glideTo } from '../../lib/reveal.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { shareUrlAt } from '../../lib/share.ts'
import { isSizeOnly } from '../../lib/itemSizes.ts'
import DesignIcon from '../DesignIcon.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import CaseItemSizes from './CaseItemSizes.tsx'
import { sameTrade } from '../../lib/tradeKey.ts'
import { type RowKey, useRowEditors } from '../../lib/useRowEditors.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import RowEditor from '../RowEditor.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'
import { itemSizesAnchor, clientItemsAnchor } from '../../lib/casePlaces.ts'
import SeenBy from '../SeenBy.tsx'

const statuses: ClientItemStatus[] = ['pending', 'bought', 'delivered']
const badgeClasses: Record<ClientItemStatus, string> = { pending: 'badge--attention', bought: 'badge--requested', delivered: 'badge--confirmed' }

type Trades = CaseClientItemsData['trades']

type Draft = ClientItemInput & { status: ClientItemStatus }

const emptyInput: Draft = { name: '', quantity: 1, specNote: '', neededBy: '', trade: '', status: 'pending', needsSize: false }

function toInput(item: ClientItem): Draft {
  const { name, quantity, specNote, neededBy, trade, status, needsSize } = item
  return { name, quantity, specNote, neededBy, trade, status, needsSize }
}

function statusNote(item: ClientItem): string {
  if (item.statusBy !== 'client' || !item.statusAt) {
    return ''
  }
  return `業主 ${formatShortDateTime(item.statusAt)} 回報${clientItemStatusLabels[item.status]}`
}

type FormProps = { initial: Draft; undoable?: boolean; trades: Trades; onSave: (input: ClientItemInput) => Promise<boolean>; onDelete?: () => Promise<unknown>; onCancel: () => void }

function ClientItemForm({ initial, undoable = false, trades, onSave, onDelete, onCancel }: FormProps) {
  const [opened] = useState(initial)
  const [input, setInput] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const listId = useId()
  const form = useRef<HTMLFormElement>(null)
  const tradeStart = trades.find((t) => sameTrade(t.trade, input.trade))
  const suggestion = tradeStart ? suggestedNeededBy(tradeStart.startsOn) : ''

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setInput((current) => ({ ...current, [key]: value }))
  }

  function send(values: Draft): Promise<boolean> {
    return onSave({ ...values, status: input.status === opened.status ? undefined : values.status })
  }

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await send({ ...input, quantity: Math.max(1, Math.trunc(input.quantity) || 1) })
    setBusy(false)
    return saved
  }

  useUnsavedEdit({ dirty: differs(input, opened), what: input.name.trim() || '自備品', save: async () => input.name.trim() !== '' && !busy && store(), undo: undoable ? () => send(opened) : undefined, element: form })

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
    <form ref={form} className="client-item-form stack" onSubmit={handleSubmit}>
      <label className="field">
        <span>品名</span>
        <input className="input" value={input.name} maxLength={100} required placeholder="例：嵌燈、冰箱、馬桶" onChange={(e) => set('name', e.target.value)} />
      </label>
      <label className="field">
        <span>數量</span>
        <input className="input" type="number" inputMode="numeric" min={1} max={9999} value={input.quantity} onChange={(e) => set('quantity', Number(e.target.value))} />
      </label>
      <label className="field">
        <span>
          規格提醒（選填）
          <SeenBy who="client" />
        </span>
        <input className="input" value={input.specNote} maxLength={200} placeholder="例：嵌燈開孔 9.5 cm" onChange={(e) => set('specNote', e.target.value)} />
      </label>
      <label className="field">
        <span>配合工種（選填）</span>
        <input className="input" list={`${listId}-trades`} value={input.trade} maxLength={30} placeholder="例：水電" onChange={(e) => set('trade', e.target.value)} />
        <datalist id={`${listId}-trades`}>
          {trades.map((t) => (
            <option key={t.trade} value={t.trade} />
          ))}
        </datalist>
      </label>
      <label className="field">
        <span>
          需送到工地日期（選填）
          <SeenBy who="client" />
        </span>
        <input className="input" type="date" value={input.neededBy} onChange={(e) => set('neededBy', e.target.value)} />
      </label>
      {tradeStart && suggestion !== input.neededBy && (
        <button type="button" className="button button--secondary button--small" onClick={() => set('neededBy', suggestion)}>
          帶入 {tradeStart.trade} 進場前 {suggestedLeadDays} 天（{formatDay(suggestion)}）
        </button>
      )}
      <div className="segmented" role="group" aria-label="狀態">
        {statuses.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={input.status === status}
            className={`segmented__option${input.status === status ? ' segmented__option--active' : ''}`}
            onClick={() => set('status', status)}
          >
            {clientItemStatusLabels[status]}
          </button>
        ))}
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={input.needsSize} onChange={(e) => set('needsSize', e.target.checked)} />
        <span>請業主填尺寸</span>
      </label>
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
            確定刪除「{opened.name}」
          </button>
        ) : (
          <button type="button" className="button button--danger-text button--small" onClick={() => setConfirmingDelete(true)}>
            刪除
          </button>
        ))}
    </form>
  )
}

function ItemRow({ item, today, onEdit }: { item: ClientItem; today: string; onEdit: () => void }) {
  const note = statusNote(item)
  const delivered = item.status === 'delivered'
  const deadlineClass = clientItemOverdue(item, today) ? 'text-danger' : clientItemDueSoon(item, today) ? 'text-warning' : 'muted'
  return (
    <li className="group__item client-item stack">
      <div className="row">
        <span className="group__title">
          {item.name}
          {quantityText(item.quantity)}
        </span>
        <span className={`badge ${badgeClasses[item.status]}`}>{clientItemStatusLabels[item.status]}</span>
      </div>
      {item.specNote && <span>規格：{item.specNote}</span>}
      {(item.neededBy || item.trade) && (
        <span className={delivered ? 'muted' : deadlineClass}>
          {[delivered ? item.neededBy && `${formatDay(item.neededBy)}前送到` : clientItemDeadlineText(item, today), item.trade && `${item.trade}進場用`].filter(Boolean).join('・')}
        </span>
      )}
      {note && <span className="muted">{note}</span>}
      <button type="button" className="button button--quiet button--small" aria-label={`編輯：${item.name}`} onClick={onEdit}>
        編輯
      </button>
    </li>
  )
}

function CaseClientItems({ caseData, onChanged }: { caseData: Case; onChanged: () => void }) {
  const [data, setData] = useState<CaseClientItemsData | null>(null)
  const rows = useRowEditors()
  const [error, setError] = useState('')
  const today = todayInTaipei()
  const section = useRef<HTMLElement>(null)
  const { hash } = useLocation()
  const loaded = data !== null

  useEffect(() => {
    const target = hash === `#${clientItemsAnchor}` ? section.current : hash === `#${itemSizesAnchor}` ? document.getElementById(itemSizesAnchor) : null
    if (loaded) {
      glideTo(target, { block: 'start' })
    }
  }, [hash, loaded])

  const { load, changed } = useFreshLoad(
    caseData.id,
    () => casePageApi.listClientItems(caseData.id),
    (listed) => {
      setData(listed)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  async function run(row: RowKey, action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      rows.close(row)
      setError('')
      load()
      onChanged()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function ensureProgressLink() {
    try {
      const { token } = await casePageApi.progressLink(caseData.id)
      setData((current) => (current ? { ...current, progressToken: token } : current))
      changed()
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  if (!data) {
    return <ErrorText message={error} />
  }
  const due = caseData.acceptedAt ? [] : data.items.filter((item) => clientItemDueSoon(item, today))
  const tracked = data.items.filter((item) => !isSizeOnly(item))
  const open = tracked.filter((item) => item.status !== 'delivered').length
  const adding = rows.isOpen('new')

  const editForm = (item: ClientItem) => (
    <RowEditor rows={rows} row={item.id}>
      <ClientItemForm
        initial={toInput(item)}
        undoable
        trades={data.trades}
        onSave={(input) => run(item.id, () => selectionsApi.updateClientItem(item.id, input))}
        onDelete={() => run(item.id, () => selectionsApi.deleteClientItem(item.id))}
        onCancel={() => rows.close(item.id)}
      />
    </RowEditor>
  )

  return (
    <>
      {!caseData.acceptedAt && (
        <CaseItemSizes
          caseData={caseData}
          items={data.items}
          progressToken={data.progressToken}
          onProgressLink={ensureProgressLink}
          onChanged={() => {
            load()
            onChanged()
          }}
          onDetails={(item) => rows.open(item.id)}
          detailsOf={(item) => isSizeOnly(item) && rows.isOpen(item.id) && editForm(item)}
        />
      )}
      <section ref={section} id={clientItemsAnchor} className="client-items stack" aria-labelledby="client-items-heading">
        <div className="row">
          <h2 id="client-items-heading" className="section-title section-title--icon">
            <DesignIcon shape="own-items" />
            業主自備品{open > 0 && <span className="muted"> {open} 項未送到</span>}
          </h2>
          {!adding && (
            <button type="button" className="button button--quiet button--small" onClick={() => rows.open('new')}>
              ＋ 新增自備品
            </button>
          )}
        </div>
        {due.length > 0 && (
          <div className="notice notice--warning stack" role="status">
            {clientItemsDueSummary(due, today).map((line) => (
              <p key={line}>{line}</p>
            ))}
            {data.progressToken ? (
              <LineShareLink className="button button--line button--small" message={clientItemsReminder(caseData, due, shareUrlAt(data.progressToken, due.length === 1 ? clientItemAnchor(due[0].id) : clientItemsAnchor), today)}>
                LINE 提醒業主
              </LineShareLink>
            ) : (
              <button type="button" className="button button--secondary button--small" onClick={() => void ensureProgressLink()}>
                產生進度連結以提醒業主
              </button>
            )}
          </div>
        )}
        <RowEditor rows={rows} row="new">
          <ClientItemForm initial={emptyInput} trades={data.trades} onSave={(input) => run('new', () => selectionsApi.createClientItem(caseData.id, input))} onCancel={() => rows.close('new')} />
        </RowEditor>
        {tracked.length > 0 && (
          <ul className="group">
            {tracked.map((item) =>
              rows.isOpen(item.id) ? (
                <li key={item.id} className="group__item">
                  {editForm(item)}
                </li>
              ) : (
                <ItemRow key={item.id} item={item} today={today} onEdit={() => rows.open(item.id)} />
              ),
            )}
          </ul>
        )}
        <ErrorText message={error} />
      </section>
    </>
  )
}

export default CaseClientItems
