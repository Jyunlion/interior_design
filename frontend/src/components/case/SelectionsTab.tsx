import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { Link, useLocation, useSearchParams } from 'react-router'
import { agendaApi, api, errorMessage, materialsApi, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, CaseClientTodo, NewSelectionInput, Selection, SelectionDeadline, SelectionInput, SelectionTakeBack } from '../../api/types.ts'
import { selectionsMessage } from '../../lib/clientMessages.ts'
import { selectionsReminderMessage } from '../../lib/clientReminders.ts'
import { canRemindTodo } from '../../lib/clientTodoReminders.ts'
import { formatNearDateTime, todayInTaipei } from '../../lib/format.ts'
import { applySelectionPrefill, asOptionOf } from '../../lib/materials.ts'
import { changeOrderOutcome } from '../../lib/crewIssues.ts'
import { priceDeltaText, readPriceForm, toPriceForm } from '../../lib/selectionPrice.ts'
import { dueDecisionText, groupsWithoutDay } from '../../lib/selectionDecisions.ts'
import PlanSpotLink from '../plan/PlanSpotLink.tsx'
import PlanSpots from '../plan/PlanSpots.tsx'
import { draftGroups, openItemsAt, openPriceNote, optionLabels, placeKey, selectionAnchor, selectionEntries, selectionTitle } from '../../lib/selections.ts'
import { missingTrades, openTrades, suggestedTrade } from '../../lib/selectionTrades.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { shareUrl } from '../../lib/share.ts'
import { selectionsBoardPath } from '../../lib/boardPaths.ts'
import { differs, useGuardedClose, useGuardedSend, useKeepTyping, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import BoardLink from '../board/BoardLink.tsx'
import ActionBar from '../ActionBar.tsx'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import { useLoaded, type Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import MaterialPicker from '../MaterialPicker.tsx'
import OpenedForm from '../OpenedForm.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SelectionPriceField from '../SelectionPriceField.tsx'
import SelectionTradeField from '../SelectionTradeField.tsx'
import ShareActions from '../ShareActions.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { useSaveToLibrary } from './useSaveToLibrary.tsx'
import MeasuredSpacePicks from './MeasuredSpacePicks.tsx'
import NewSelectionDeadline from './NewSelectionDeadline.tsx'
import SelectionDecideBy from './SelectionDecideBy.tsx'
import SelectionPriceDraft from './SelectionPriceDraft.tsx'
import SelectionsToRedo from './SelectionsToRedo.tsx'
import SurfacesLink from './SurfacesLink.tsx'
import TakenBackAnswers from './TakenBackAnswers.tsx'
import UndatedSelections from './UndatedSelections.tsx'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import RowEditor from '../RowEditor.tsx'
import '../../styles/selections.css'

const emptyInput: SelectionInput = { location: '', item: '', spec: '', note: '', trade: '', photoIds: [], priceDelta: null }

function addKey({ location, item }: SelectionInput): string {
  return `${location}-${item}`
}

type Saved = { id: number; text: string }

type Run = (action: () => Promise<unknown>) => Promise<boolean>

const noTrades: string[] = []

function SelectionsTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [selections, setSelections] = useState<Selection[]>([])
  const [phase, setPhase] = useState<Needed['phase']>('loading')
  const loaded = phase === 'ready'
  const [params] = useSearchParams()
  const [added, setAdded] = useState<SelectionInput[]>(() => (params.has('add') ? [{ ...emptyInput, location: params.get('add') ?? '' }] : []))
  const rows = useRowEditors(added[0] && addKey(added[0]))
  const adding = added.filter((input) => rows.isOpen(addKey(input)))
  const [error, setError] = useState('')
  const [linkToken, setLinkToken] = useState('')
  const scheduleInfo = useLoaded(`schedule:${caseData.id}`, () => api.listCaseSchedule(caseData.id).then(openTrades))
  const scheduled = scheduleInfo.value ?? noTrades
  const [takeBacks, setTakeBacks] = useState<SelectionTakeBack[]>([])
  const [waiting, setWaiting] = useState<CaseClientTodo | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  const [openedPlaces, setOpenedPlaces] = useState<Record<string, boolean>>({})

  const { load: loadSelections } = useFreshLoad(
    caseData.id,
    () => api.listSelections(caseData.id),
    (result) => {
      setSelections(result)
      setPhase('ready')
    },
    (failure) => {
      setPhase((current) => (current === 'ready' ? current : 'failed'))
      setError(errorMessage(failure))
    },
  )
  const { load: loadTakeBacks } = useFreshLoad(caseData.id, () => api.listSelectionTakeBacks(caseData.id), setTakeBacks, () => setTakeBacks([]))
  const { load: loadWaiting, changed: waitingChanged } = useFreshLoad(
    caseData.id,
    () => api.clientTodos(caseData.id),
    (todos) => setWaiting(todos.find((todo) => todo.kind === 'selections') ?? null),
    () => setWaiting(null),
  )

  function load() {
    void loadSelections()
    void loadTakeBacks()
    void loadWaiting()
  }

  function reload() {
    setPhase('loading')
    load()
  }
  const tradeNeeds: Needed[] = [{ phase, reload }, scheduleInfo]

  const { hash } = useLocation()
  const linked = selections.find(({ id }) => hash === `#${selectionAnchor(id)}`)
  const linkedPlace = linked && placeKey(linked)
  const revealed = selections.find(({ id }) => id === saved?.id) ?? linked
  const revealedAnchor = revealed ? selectionAnchor(revealed.id) : ''
  useEffect(() => {
    const row = document.getElementById(revealedAnchor)
    return row ? revealWhenSettled(row) : undefined
  }, [saved, revealedAnchor, revealed?.status])

  const run: Run = async (action) => {
    setError('')
    try {
      await action()
      load()
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const today = todayInTaipei()
  const waitingGroups = draftGroups(selections)
  const drafts = waitingGroups.length
  const undated = groupsWithoutDay(waitingGroups)
  const leading = new Set(waitingGroups.map((group) => group.options[0].id))
  const labels = optionLabels(selections)
  const removed = takeBacks.filter((entry) => entry.selectionId === null)
  const untraded = missingTrades(selections, scheduled)
  const suggest: Suggest = (place) => suggestedTrade(place, selections, scheduled)
  const taxRate = caseData.summary?.taxRate ?? 0
  const entries = selectionEntries(selections, ({ id }) => untraded.has(id))

  const isOpen = (place: string) => openedPlaces[place] ?? place === linkedPlace
  const setPlaceOpen = (place: string, open: boolean) => setOpenedPlaces((current) => ({ ...current, [place]: open }))

  function startAdding(input: SelectionInput) {
    setSaved(null)
    setAdded((current) => [...current.filter((other) => rows.isOpen(addKey(other)) && addKey(other) !== addKey(input)), input])
    rows.open(addKey(input))
  }

  const addOption = ({ location, item, trade }: Selection) => startAdding({ ...emptyInput, location, item, trade })

  async function recordReminder() {
    try {
      const reminder = await api.recordSelectionsReminder(caseData.id)
      setWaiting((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt ?? undefined, remindCount: reminder.remindCount })
      waitingChanged()
      setError('')
      onChanged?.()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const handleLink = useGuardedSend(async () => {
    try {
      setLinkToken((await api.selectionsLink(caseData.id)).token)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  const row = (selection: Selection) => (
    <SelectionRow
      key={selection.id}
      caseId={caseData.id}
      selection={selection}
      optionLabel={labels.get(selection.id)}
      onAddOption={() => addOption(selection)}
      taxRate={taxRate}
      run={(action) => {
        setPlaceOpen(placeKey(selection), true)
        return run(action)
      }}
      scheduled={scheduled}
      suggest={suggest}
      tradeNeeds={tradeNeeds}
      leading={leading.has(selection.id)}
      missingTrade={untraded.get(selection.id)}
      takeBacks={takeBacks.filter((entry) => entry.selectionId === selection.id)}
      saved={saved?.id === selection.id ? saved.text : ''}
      onSaved={(text) => setSaved(text ? { id: selection.id, text } : null)}
    />
  )

  return (
    <section className="stack">
      <ErrorText message={error} reveal />
      <SurfacesLink caseId={caseData.id} />
      <h2 className="section-title">
        <span>
          選材 {drafts > 0 && <span className="muted">{drafts} 項待業主確認</span>}
        </span>
        {selections.some(({ photoIds }) => photoIds.length > 0) && <BoardLink to={selectionsBoardPath(caseData.id)} />}
      </h2>
      {untraded.size > 0 && (
        <p className="notice notice--warning" role="status">
          {untraded.size} 項還沒設工種，{[...new Set(untraded.values())].join('、')}師傅的連結看不到。
        </p>
      )}
      {drafts > 0 && !linkToken && (
        <button type="button" className="button button--secondary button--small" onClick={() => handleLink()}>
          選材確認連結給業主
        </button>
      )}
      {waiting?.token && canRemindTodo(waiting, today) && (
        <ClientWaitReminder
          label="選材確認提醒"
          waiting={[waiting.waitingDays > 0 && `已等業主 ${waiting.waitingDays} 天`, `還有 ${waiting.count ?? 0} 項選材沒確認`, dueDecisionText(waiting.decisions, today)].filter(Boolean).join('，')}
          message={selectionsReminderMessage(caseData, waiting.count ?? 0, shareUrl(waiting.token), waiting.decisions)}
          lastRemindedAt={waiting.lastRemindedAt}
          remindCount={waiting.remindCount}
          onRemind={() => void recordReminder()}
        />
      )}
      {linkToken && (
        <ShareActions
          reveal
          token={linkToken}
          title="選材確認連結"
          message={selectionsMessage(caseData)}
          onShared={() => void run(() => api.recordShareLinkSent(linkToken))}
          extra={<UndatedSelections groups={undated} onSet={(day) => run(() => Promise.all(undated.map((group) => api.setSelectionDecideBy(group.options[0].id, day))))} />}
        />
      )}
      {adding.length === 0 && <SelectionsToRedo selections={selections} onAddOption={addOption} />}
      <SelectionPriceDraft caseId={caseData.id} selections={selections} taxRate={taxRate} quoteConfirmed={(caseData.summary?.contractTotal ?? 0) > 0} run={run} />
      {adding.map((input) => (
        <RowEditor key={addKey(input)} rows={rows} row={addKey(input)}>
          <OpenedForm label="新增選材">
            <SelectionForm
              caseId={caseData.id}
              initial={input}
              taxRate={taxRate}
              openItems={(location) => openItemsAt(selections, location)}
              submitLabel="加入選材"
              setsDeadline
              scheduled={scheduled}
              suggest={suggest}
              tradeNeeds={tradeNeeds}
              onCancel={() => rows.close(addKey(input))}
              onSubmit={async (filled) => {
                const created: { id?: number } = {}
                const stored = await run(async () => Object.assign(created, await api.createSelection(caseData.id, filled)))
                if (stored) {
                  rows.close(addKey(input))
                  setSaved({ id: created.id ?? 0, text: '已加入' })
                }
                return stored
              }}
            />
          </OpenedForm>
        </RowEditor>
      ))}
      {loaded && selections.length === 0 && adding.length === 0 && <p className="empty">還沒有選材紀錄。同一位置、同一項目新增兩筆以上，業主會從中挑一個。</p>}
      {selections.length > 0 && (
        <PlanSpots caseId={caseData.id}>
          <ul className="group">
            {entries.map(({ key, confirmed, rows }) =>
              confirmed ? (
                <SettledPlace key={key} confirmed={confirmed} open={isOpen(key)} onToggle={() => setPlaceOpen(key, !isOpen(key))}>
                  {rows.map(row)}
                </SettledPlace>
              ) : (
                rows.map(row)
              ),
            )}
          </ul>
        </PlanSpots>
      )}
      {removed.length > 0 && (
        <section className="stack">
          <h3>選項已刪除，業主收回過的回覆</h3>
          <TakenBackAnswers takeBacks={removed} titled />
        </section>
      )}
      {adding.length === 0 && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => startAdding(emptyInput)}>
            新增選材
          </button>
        </ActionBar>
      )}
    </section>
  )
}

type SettledPlaceProps = { confirmed: Selection; open: boolean; onToggle: () => void; children: ReactNode }

function SettledPlace({ confirmed, open, onToggle, children }: SettledPlaceProps) {
  const rows = useRef<HTMLUListElement>(null)
  const toggle = useGuardedClose(rows, onToggle)
  return (
    <li>
      <button type="button" className="settled-selection" aria-expanded={open} onClick={toggle}>
        <span className="settled-selection__text">
          <strong>{selectionTitle(confirmed)}</strong> <span className="muted">{[confirmed.spec, openPriceNote(confirmed)].filter(Boolean).join('・')}</span>
        </span>
        <span className="settled-selection__status">✓ {confirmed.inPersonAt ? '當面選定' : '已確認'}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ul ref={rows} className="settled-selection__rows">
          {children}
        </ul>
      )}
    </li>
  )
}

type Suggest = (place: Pick<SelectionInput, 'location' | 'item'>) => string

type TradeProps = { scheduled: string[]; suggest: Suggest }

type FormProps = TradeProps & {
  caseId: number
  taxRate: number
  tradeNeeds: Needed[]
  openItems?: (location: string) => string[]
  initial?: SelectionInput
  submitLabel: string
  setsDeadline?: boolean
  onSubmit: (input: NewSelectionInput) => Promise<boolean>
  onCancel: () => void
}

function SelectionForm({ caseId, taxRate, openItems = () => [], initial = emptyInput, submitLabel, setsDeadline = false, scheduled, suggest, tradeNeeds, onSubmit, onCancel }: FormProps) {
  const [input, setInput] = useState<SelectionInput>(initial)
  const [tradePicked, setTradePicked] = useState(initial.trade !== '')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [picking, setPicking] = useState(false)
  const [prefill, setPrefill] = useState<SelectionInput | null>(null)
  const [separateAt, setSeparateAt] = useState('')
  const [price, setPrice] = useState(() => toPriceForm(initial.priceDelta))
  const [deadline, setDeadline] = useState<SelectionDeadline>({})
  const priceField = useFieldError<'amount'>()
  const form = useRef<HTMLFormElement>(null)
  const asOption = setsDeadline && initial.item !== ''
  const set = (patch: Partial<SelectionInput>) => setInput((current) => ({ ...current, ...patch }))

  const trade = tradePicked ? input.trade : suggest(input)

  const submission = useWhenLoaded(tradePicked ? [] : tradeNeeds, () => void store())
  const handling = busy || submission.waiting

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const priced = readPriceForm(price)
    if ('error' in priced) {
      priceField.fail('amount', priced.error)
    } else if (!handling) {
      submission.start()
    }
  }

  async function store(): Promise<boolean> {
    const priced = readPriceForm(price)
    if ('error' in priced) {
      priceField.fail('amount', priced.error)
      return false
    }
    setBusy(true)
    const stored = await onSubmit({ ...input, trade, priceDelta: priced.delta, ...deadline, decideBy: deadline.decideBy || undefined })
    setBusy(false)
    return stored
  }

  const complete = photosPending === 0 && input.item.trim() !== '' && input.spec.trim() !== ''
  useUnsavedEdit({
    dirty: differs(input, initial) || differs(price, toPriceForm(initial.priceDelta)) || Boolean(deadline.decideBy),
    what: input.item.trim() || '選材',
    save: async () => complete && !handling && (tradePicked || allLoaded(tradeNeeds)) && store(),
    element: form,
  })

  const items = openItems(input.location)
  const joined = prefill !== null && items.includes(input.item.trim())
  const askWhichItem = prefill !== null && !joined && items.length > 0 && separateAt !== input.location.trim()

  async function fillFrom(materialId: number) {
    const next = await materialsApi.toSelection(caseId, materialId)
    setInput((current) => applySelectionPrefill(current, next, prefill))
    setTradePicked((picked) => picked || next.trade !== '')
    setPrefill(next)
  }

  return (
    <>
      <form ref={form} className="card stack" onSubmit={handleSubmit}>
        <button type="button" className="button button--secondary" onClick={() => setPicking(true)}>
          從材料庫帶入
        </button>
        {!asOption && <MeasuredSpacePicks caseId={caseId} value={input.location} onPick={(location) => set({ location })} />}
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
        {askWhichItem && (
          <div className="notice notice--warning stack" role="group" aria-label="是不是同一項的選項">
            <p>「{input.location.trim()}」已經有還沒定案的選材，這個材料是其中一項的另一個選項嗎？</p>
            <div className="button-row">
              {items.map((item) => (
                <button key={item} type="button" className="button button--primary button--small" onClick={() => setInput((current) => asOptionOf(current, item, prefill))}>
                  是「{item}」的選項
                </button>
              ))}
              <button type="button" className="button button--secondary button--small" onClick={() => setSeparateAt(input.location.trim())}>
                不是，另一項
              </button>
            </div>
          </div>
        )}
        {joined && <p className="hint">會和「{input.item.trim()}」的其他選項放在一起，讓業主挑一個。</p>}
        <label className="field">
          <span>品牌、型號或色號</span>
          <input className="input" placeholder="例：冠軍 60x60 霧面灰" value={input.spec} onChange={(e) => set({ spec: e.target.value })} />
        </label>
        <label className="field">
          <span>備註（選填）</span>
          <input className="input" placeholder="例：貼法 1/3 錯縫、填縫劑淺灰" value={input.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <SelectionPriceField value={price} taxRate={taxRate} field={priceField} onChange={setPrice} />
        <SelectionTradeField
          value={trade}
          scheduled={scheduled}
          onChange={(next) => {
            setTradePicked(true)
            set({ trade: next })
          }}
        />
        {setsDeadline && <NewSelectionDeadline caseId={caseId} planned={{ ...input, trade }} value={deadline} onChange={setDeadline} />}
        <PhotoUploader caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} onPendingChange={setPhotosPending} />
        {submission.failed && (
          <LoadRetryNotice text="工班排程沒載入，不知道這項該給哪個工種看，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
        )}
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="button button--primary" disabled={handling || !complete} aria-busy={handling}>
            {handling ? '處理中…' : submitLabel}
          </button>
        </div>
      </form>
      {picking && <MaterialPicker onPick={(material) => fillFrom(material.id)} onClose={() => setPicking(false)} />}
    </>
  )
}

type RowProps = TradeProps & { tradeNeeds: Needed[]; taxRate: number; missingTrade?: string; leading: boolean; takeBacks: SelectionTakeBack[]; caseId: number; selection: Selection; optionLabel?: string; saved: string; onAddOption: () => void; onSaved: (text: string) => void; run: Run }

const statusBadges = {
  draft: { label: '待確認', className: 'badge--warning' },
  confirmed: { label: '業主已確認', className: 'badge--paid' },
  declined: { label: '業主沒選', className: '' },
  rejected: { label: '業主都不喜歡', className: 'badge--rejected' },
} as const

function TradeEditor({ selection, scheduled, suggest, run, onClose }: TradeProps & { selection: Selection; run: Run; onClose: () => void }) {
  const [trade, setTrade] = useState(selection.trade || suggest(selection))
  const [busy, setBusy] = useState(false)

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await run(() => api.setSelectionTrade(selection.id, { trade }))
    setBusy(false)
    if (saved) {
      onClose()
    }
    return saved
  }

  const { form, submit } = useKeepTyping({ value: trade, what: `${selectionTitle(selection)}的工種`, save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit}>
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

function SelectionRow({ caseId, taxRate, selection, optionLabel, onAddOption, run, scheduled, suggest, tradeNeeds, missingTrade, leading, takeBacks, saved, onSaved }: RowProps) {
  const [editingTrade, setEditingTrade] = useState(false)
  const [editing, setEditing] = useState(false)
  const confirmed = selection.status === 'confirmed'
  const draft = selection.status === 'draft'
  const rejected = selection.status === 'rejected'
  const price = priceDeltaText(selection.priceDelta)
  const badge = selection.inPersonAt ? { ...statusBadges.confirmed, label: '當面選定' } : statusBadges[selection.status]
  const title = selectionTitle(selection)
  const library = useSaveToLibrary(() => materialsApi.saveSelection(selection.id))
  const hasFoot = !editingTrade && (draft || confirmed) && Boolean(missingTrade)
  const { menu, confirm } = useRowMenu({
    subject: `${title}（${selection.spec}）`,
    bare: !hasFoot,
    actions: [
      ...(draft ? [{ label: '編輯', onSelect: startEditing }] : []),
      ...(draft ? [{ label: '加一個選項', onSelect: onAddOption }] : []),
      ...(confirmed && !editingTrade ? [{ label: selection.trade ? '改工種' : missingTrade ? '其他工種' : '選工種', onSelect: () => setEditingTrade(true) }] : []),
      ...(library.action ? [library.action] : []),
    ],
    remove:
      draft || rejected
        ? {
            label: `${title}（${selection.spec}）`,
            consequence: draft ? '業主的選材連結上也不會再有這個選項。' : '業主回覆「都不喜歡」的紀錄和留言也會刪除。',
            onDelete: deleteThenReload(run, () => api.deleteSelection(selection.id)),
          }
        : undefined,
  })

  async function choose(chosen: boolean) {
    onSaved('')
    if (await run(() => agendaApi.choose(selection.id, chosen))) {
      onSaved(chosen ? '已記成當面選定' : '已改回待確認')
    }
  }

  function startEditing() {
    onSaved('')
    setEditing(true)
  }

  if (editing) {
    return (
      <li className="group__item">
        <SelectionForm
          caseId={caseId}
          taxRate={taxRate}
          initial={selection}
          submitLabel="儲存"
          scheduled={scheduled}
          suggest={suggest}
          tradeNeeds={tradeNeeds}
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const stored = await run(() => api.updateSelection(selection.id, input))
            if (stored) {
              setEditing(false)
              onSaved('已儲存')
            }
            return stored
          }}
        />
      </li>
    )
  }

  return (
    <li id={selectionAnchor(selection.id)} className={`group__item${selection.status === 'declined' || rejected ? ' selection--declined' : ''}`}>
      <div className="card-head">
        <span className="group__title">
          {title}
          {optionLabel && <span className="muted">（{optionLabel}）</span>}
        </span>
        <span className={`badge ${badge.className}`}>{badge.label}</span>
        {!hasFoot && menu}
      </div>
      {saved && (
        <p className="selection-saved" role="status">
          ✓ {saved}
        </p>
      )}
      <p className="selection-spec">{selection.spec}</p>
      {price && <p className="selection-price">{price}</p>}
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
        <div className="row">
          <p className="hint">{selection.inPersonAt ? `${formatNearDateTime(selection.inPersonAt)} 當面記下` : `${selection.confirmedBy} 於 ${formatNearDateTime(selection.confirmedAt)} 確認`}</p>
          {selection.inPersonUndo && (
            <button type="button" className="button button--quiet button--small selection-in-person" aria-label={`改回待確認：${title}`} onClick={() => choose(false)}>
              改回待確認
            </button>
          )}
        </div>
      )}
      {rejected && selection.rejectedAt && (
        <p className="hint">
          {selection.rejectedBy} 於 {formatNearDateTime(selection.rejectedAt)} 回覆
        </p>
      )}
      {selection.clientComment && <p className="selection-comment pre-wrap">業主留言：{selection.clientComment}</p>}
      <TakenBackAnswers takeBacks={takeBacks} />
      {selection.changeOrderId && (
        <p>
          <Link to={`/change-orders/${selection.changeOrderId}`}>
            {changeOrderOutcome({ changeOrderNumber: selection.changeOrderNumber ?? 0, changeOrderStatus: selection.changeOrderStatus ?? '' })}
          </Link>
        </p>
      )}
      {confirmed && selection.priceSettled && !selection.changeOrderId && (
        <div className="row">
          <span className="muted">價差不另開變更單</span>
          <button type="button" className="button button--quiet button--small" aria-label={`改成要開變更單：${title}`} onClick={() => run(() => api.settleSelectionPrices(caseId, [selection.id], false))}>
            改成要開
          </button>
        </div>
      )}
      {(draft || (selection.trade && !editingTrade)) && (
        <div className="row">
          {selection.trade && !editingTrade && <span className="muted">工種：{selection.trade}</span>}
          {draft && (
            <button type="button" className="button button--secondary button--small selection-in-person" aria-label={`業主當面選定：${title}（${selection.spec}）`} onClick={() => choose(true)}>
              業主當面選定
            </button>
          )}
        </div>
      )}
      {editingTrade && <TradeEditor selection={selection} scheduled={scheduled} suggest={suggest} run={run} onClose={() => setEditingTrade(false)} />}
      {leading && selection.decision && <SelectionDecideBy title={title} decision={selection.decision} onSave={(day, leadDays) => run(() => api.setSelectionDecideBy(selection.id, day, leadDays))} />}
      {hasFoot && (
        <div className="card-foot">
          <button type="button" className="button button--secondary button--small" onClick={() => run(() => api.setSelectionTrade(selection.id, { trade: missingTrade ?? '' }))}>
            設為{missingTrade}
          </button>
          {menu}
        </div>
      )}
      {(confirmed || leading) && <PlanSpotLink kind="selection" id={selection.id} name={title} />}
      {confirm}
      {library.result}
    </li>
  )
}

export default SelectionsTab
