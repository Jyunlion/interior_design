import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage, materialsApi, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, CaseClientTodo, Selection, SelectionInput } from '../../api/types.ts'
import { selectionsMessage } from '../../lib/clientMessages.ts'
import { selectionsReminderMessage, waitedTooLong } from '../../lib/clientReminders.ts'
import { formatDateTime } from '../../lib/format.ts'
import { applySelectionPrefill } from '../../lib/materials.ts'
import { draftGroups, optionLabels, selectionTitle } from '../../lib/selections.ts'
import { missingTrades, openTrades, suggestedTrade } from '../../lib/selectionTrades.ts'
import { shareUrl } from '../../lib/share.ts'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import ErrorText from '../ErrorText.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SelectionTradeField from '../SelectionTradeField.tsx'
import ShareActions from '../ShareActions.tsx'
import SaveToLibrary from './SaveToLibrary.tsx'

const emptyInput: SelectionInput = { location: '', item: '', spec: '', note: '', trade: '', photoIds: [] }

type Run = (action: () => Promise<unknown>) => Promise<boolean>

function SelectionsTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [selections, setSelections] = useState<Selection[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState<SelectionInput | null>(null)
  const [error, setError] = useState('')
  const [linkToken, setLinkToken] = useState('')
  const [scheduled, setScheduled] = useState<string[]>([])
  const [waiting, setWaiting] = useState<CaseClientTodo | null>(null)

  const load = useCallback(() => {
    api
      .listSelections(caseData.id)
      .then((result) => {
        setSelections(result)
        setLoaded(true)
      })
      .catch((failure) => setError(errorMessage(failure)))
    api
      .clientTodos(caseData.id)
      .then((todos) => setWaiting(todos.find((todo) => todo.kind === 'selections') ?? null))
      .catch(() => setWaiting(null))
  }, [caseData.id])

  useEffect(load, [load])

  useEffect(() => {
    api
      .listCaseSchedule(caseData.id)
      .then((assignments) => setScheduled(openTrades(assignments)))
      .catch(() => setScheduled([]))
  }, [caseData.id])

  const run: Run = async (action) => {
    try {
      await action()
      setError('')
      load()
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const drafts = draftGroups(selections).length
  const labels = optionLabels(selections)
  const untraded = missingTrades(selections, scheduled)
  const suggest: Suggest = (place) => suggestedTrade(place, selections, scheduled)

  async function recordReminder() {
    try {
      const reminder = await api.recordSelectionsReminder(caseData.id)
      setWaiting((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt ?? undefined, remindCount: reminder.remindCount })
      setError('')
      onChanged?.()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function handleLink() {
    try {
      setLinkToken((await api.selectionsLink(caseData.id)).token)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      <p className="hint">
        {'同一位置、同一項目新增兩筆以上，業主會從中挑一個。'}
        {drafts > 0 && `目前有 ${drafts} 項待業主確認。`}
      </p>
      {untraded.size > 0 && (
        <p className="notice notice--warning" role="status">
          {untraded.size} 項還沒設工種，{[...new Set(untraded.values())].join('、')}師傅的連結看不到。
        </p>
      )}
      {drafts > 0 && !linkToken && (
        <button type="button" className="button button--secondary button--small" onClick={handleLink}>
          選材確認連結給業主
        </button>
      )}
      {waiting?.token && waitedTooLong(waiting.waitingDays) && (
        <ClientWaitReminder
          label="選材確認提醒"
          waiting={`選材連結傳出 ${waiting.waitingDays} 天，還有 ${waiting.count ?? 0} 項業主還沒確認`}
          message={selectionsReminderMessage(caseData, waiting.count ?? 0, shareUrl(waiting.token))}
          lastRemindedAt={waiting.lastRemindedAt}
          remindCount={waiting.remindCount}
          onRemind={() => void recordReminder()}
        />
      )}
      {linkToken && (
        <ShareActions
          token={linkToken}
          title="選材確認連結"
          message={selectionsMessage(caseData)}
        />
      )}
      {adding ? (
        <SelectionForm
          key={`${adding.location}-${adding.item}`}
          caseId={caseData.id}
          initial={adding}
          submitLabel="加入選材"
          scheduled={scheduled}
          suggest={suggest}
          onCancel={() => setAdding(null)}
          onSubmit={async (input) => {
            if (await run(() => api.createSelection(caseData.id, input))) {
              setAdding(null)
            }
          }}
        />
      ) : (
        <button type="button" className="button button--secondary button--block" onClick={() => setAdding(emptyInput)}>
          ＋ 新增選材
        </button>
      )}
      {loaded && selections.length === 0 && !adding && <p className="empty">還沒有選材紀錄。</p>}
      {selections.length > 0 && (
        <ul className="group">
          {selections.map((selection) => (
            <SelectionRow
              key={selection.id}
              caseId={caseData.id}
              selection={selection}
              optionLabel={labels.get(selection.id)}
              onAddOption={() => {
                setAdding({ ...emptyInput, location: selection.location, item: selection.item, trade: selection.trade })
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              run={run}
              scheduled={scheduled}
              suggest={suggest}
              missingTrade={untraded.get(selection.id)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

type Suggest = (place: Pick<SelectionInput, 'location' | 'item'>) => string

type TradeProps = { scheduled: string[]; suggest: Suggest }

type FormProps = TradeProps & {
  caseId: number
  initial?: SelectionInput
  submitLabel: string
  onSubmit: (input: SelectionInput) => Promise<void>
  onCancel: () => void
}

function SelectionForm({ caseId, initial = emptyInput, submitLabel, scheduled, suggest, onSubmit, onCancel }: FormProps) {
  const [input, setInput] = useState<SelectionInput>(initial)
  const [tradePicked, setTradePicked] = useState(initial.trade !== '')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [picking, setPicking] = useState(false)
  const [prefill, setPrefill] = useState<SelectionInput | null>(null)
  const set = (patch: Partial<SelectionInput>) => setInput((current) => ({ ...current, ...patch }))

  const trade = tradePicked ? input.trade : suggest(input)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    await onSubmit({ ...input, trade })
    setBusy(false)
  }

  async function fillFrom(materialId: number) {
    const next = await materialsApi.toSelection(caseId, materialId)
    setInput((current) => applySelectionPrefill(current, next, prefill))
    setTradePicked((picked) => picked || next.trade !== '')
    setPrefill(next)
  }

  return (
    <>
      <form className="card stack" onSubmit={handleSubmit}>
        <button type="button" className="button button--secondary" onClick={() => setPicking(true)}>
          從材料庫帶入
        </button>
        <div className="grid-2">
          <label className="field">
            <span>位置</span>
            <input className="input" placeholder="例：客浴" value={input.location} onChange={(e) => set({ location: e.target.value })} />
          </label>
          <label className="field">
            <span>項目</span>
            <input className="input" placeholder="例：地磚" value={input.item} onChange={(e) => set({ item: e.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>品牌、型號或色號</span>
          <input className="input" placeholder="例：冠軍 60x60 霧面灰" value={input.spec} onChange={(e) => set({ spec: e.target.value })} />
        </label>
        <label className="field">
          <span>備註（選填）</span>
          <input className="input" placeholder="例：貼法 1/3 錯縫、填縫劑淺灰" value={input.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <SelectionTradeField
          value={trade}
          scheduled={scheduled}
          onChange={(next) => {
            setTradePicked(true)
            set({ trade: next })
          }}
        />
        <PhotoUploader caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} onPendingChange={setPhotosPending} />
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="button button--primary" disabled={busy || photosPending > 0 || !input.item.trim() || !input.spec.trim()}>
            {submitLabel}
          </button>
        </div>
      </form>
      {picking && <MaterialPicker onPick={(material) => fillFrom(material.id)} onClose={() => setPicking(false)} />}
    </>
  )
}

type RowProps = TradeProps & { missingTrade?: string; caseId: number; selection: Selection; optionLabel?: string; onAddOption: () => void; run: Run }

const statusBadges = {
  draft: { label: '待確認', className: 'badge--warning' },
  confirmed: { label: '業主已確認', className: 'badge--paid' },
  declined: { label: '業主沒選', className: '' },
} as const

function TradeEditor({ selection, scheduled, suggest, run, onClose }: TradeProps & { selection: Selection; run: Run; onClose: () => void }) {
  const [trade, setTrade] = useState(selection.trade || suggest(selection))
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const saved = await run(() => api.setSelectionTrade(selection.id, { trade }))
    setBusy(false)
    if (saved) {
      onClose()
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      <SelectionTradeField value={trade} scheduled={scheduled} onChange={setTrade} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存工種
        </button>
      </div>
    </form>
  )
}

function SelectionRow({ caseId, selection, optionLabel, onAddOption, run, scheduled, suggest, missingTrade }: RowProps) {
  const [editingTrade, setEditingTrade] = useState(false)
  const [editing, setEditing] = useState(false)
  const confirmed = selection.status === 'confirmed'
  const draft = selection.status === 'draft'
  const badge = statusBadges[selection.status]

  if (editing) {
    return (
      <li className="group__item">
        <SelectionForm
          caseId={caseId}
          initial={selection}
          submitLabel="儲存"
          scheduled={scheduled}
          suggest={suggest}
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            if (await run(() => api.updateSelection(selection.id, input))) {
              setEditing(false)
            }
          }}
        />
      </li>
    )
  }

  const title = selectionTitle(selection)
  return (
    <li className={`group__item${selection.status === 'declined' ? ' selection--declined' : ''}`}>
      <div className="row">
        <span className="group__title">
          {title}
          {optionLabel && <span className="muted">（{optionLabel}）</span>}
        </span>
        <span className={`badge ${badge.className}`}>{badge.label}</span>
      </div>
      <p>{selection.spec}</p>
      {selection.note && <p className="muted pre-wrap">{selection.note}</p>}
      {selection.photoIds.length > 0 && (
        <div className="photo-grid">
          {selection.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt={`${title} 樣品照片`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {confirmed && selection.confirmedAt && (
        <p className="hint">
          {selection.confirmedBy} 於 {formatDateTime(selection.confirmedAt)} 確認
        </p>
      )}
      {selection.trade && !editingTrade && <p className="muted">工種：{selection.trade}</p>}
      {editingTrade && <TradeEditor selection={selection} scheduled={scheduled} suggest={suggest} run={run} onClose={() => setEditingTrade(false)} />}
      {confirmed && !editingTrade && (
        <div className="button-row">
          {missingTrade && (
            <button type="button" className="button button--secondary button--small" onClick={() => run(() => api.setSelectionTrade(selection.id, { trade: missingTrade }))}>
              設為{missingTrade}
            </button>
          )}
          <button type="button" className="button button--quiet button--small" aria-label={`${selection.trade ? '改工種' : '選工種'}：${title}`} onClick={() => setEditingTrade(true)}>
            {selection.trade ? '改工種' : missingTrade ? '其他工種' : '選工種'}
          </button>
        </div>
      )}
      {draft && (
        <div className="button-row">
          {missingTrade && (
            <button type="button" className="button button--secondary button--small" onClick={() => run(() => api.setSelectionTrade(selection.id, { trade: missingTrade }))}>
              設為{missingTrade}
            </button>
          )}
          <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
            編輯
          </button>
          <button type="button" className="button button--quiet button--small" onClick={onAddOption}>
            ＋ 加一個選項
          </button>
          <button type="button" className="button button--danger-text button--small" onClick={() => run(() => api.deleteSelection(selection.id))}>
            刪除
          </button>
        </div>
      )}
      <div className="button-row">
        <SaveToLibrary save={() => materialsApi.saveSelection(selection.id)} title={title} />
      </div>
    </li>
  )
}

export default SelectionsTab
