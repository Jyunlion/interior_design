import { useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { api, errorMessage, photoUrl, signatureUrl, thumbUrl } from '../../api/client.ts'
import SignatureImage from '../SignatureImage.tsx'
import type { Case, CaseClientTodo, PunchDispatch, PunchItem, PunchItemInput } from '../../api/types.ts'
import { acceptanceMessage } from '../../lib/clientMessages.ts'
import { acceptanceReminderMessage, waitedTooLong } from '../../lib/clientReminders.ts'
import { formatNearDate, formatNearDateTime } from '../../lib/format.ts'
import { awaitingConfirmation, openItemsByTrade, punchMessage } from '../../lib/punch.ts'
import { punchAnchor } from '../../lib/planPins.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { shareUrl } from '../../lib/share.ts'
import { differs, useGuardedClose, useGuardedSend, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ActionBar from '../ActionBar.tsx'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import ErrorText from '../ErrorText.tsx'
import OpenedForm from '../OpenedForm.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ShareActions from '../ShareActions.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import PlanSpotLink from '../plan/PlanSpotLink.tsx'
import PlanSpots from '../plan/PlanSpots.tsx'
import CaseRepairs from './CaseRepairs.tsx'

type Props = { caseData: Case; onChanged: () => void }

const emptyInput: PunchItemInput = { location: '', description: '', trade: '', photoIds: [] }

function PunchTab({ caseData, onChanged }: Props) {
  const [items, setItems] = useState<PunchItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [linkToken, setLinkToken] = useState('')
  const [dispatched, setDispatched] = useState<PunchDispatch & { tradeKey: string } | null>(null)
  const [error, setError] = useState('')
  const [acceptanceTodo, setAcceptanceTodo] = useState<CaseClientTodo | null>(null)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(0)
  const [ticked, setTicked] = useState<number[]>([])

  const { load: loadItems } = useFreshLoad(
    caseData.id,
    () => api.listPunchItems(caseData.id),
    (result) => {
      setItems(result)
      setLoaded(true)
    },
    (failure) => setError(errorMessage(failure)),
  )
  useWhenRecorded(caseData.id, loadItems)
  const { load: loadAcceptance, changed: acceptanceChanged } = useFreshLoad(
    caseData.id,
    () => api.clientTodos(caseData.id),
    (todos) => setAcceptanceTodo(todos.find((todo) => todo.kind === 'acceptance') ?? null),
    () => setAcceptanceTodo(null),
  )

  useEffect(() => {
    const linked = loaded && window.location.hash.startsWith(`#${punchAnchor('')}`) ? document.getElementById(window.location.hash.slice(1)) : null
    return linked ? revealWhenSettled(linked) : undefined
  }, [loaded])

  const refresh = () => {
    void loadItems()
    void loadAcceptance()
    onChanged()
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError('')
    try {
      await action()
      refresh()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const handleLink = useGuardedSend(async () => {
    try {
      setLinkToken((await api.acceptanceLink(caseData.id)).token)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  async function recordReminder() {
    try {
      const reminder = await api.recordAcceptanceReminder(caseData.id)
      setAcceptanceTodo((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt ?? undefined, remindCount: reminder.remindCount })
      acceptanceChanged()
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const handleDispatch = useGuardedSend(async (tradeKey: string) => {
    try {
      setDispatched({ ...(await api.dispatchPunchTrade(caseData.id, tradeKey)), tradeKey })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  const openCount = items.filter((item) => item.status === 'open').length
  const listed = items.filter((item) => item.status === 'open' || ticked.includes(item.id))
  const settled = items.filter((item) => !listed.includes(item))
  const tradeGroups = openItemsByTrade(items)
  const dispatchedGroup = dispatched && tradeGroups.find((group) => group.tradeKey === dispatched.tradeKey)
  const waiting = awaitingConfirmation(items).length

  function startAdding() {
    setAdded(0)
    setAdding(true)
  }

  const row = (item: PunchItem) => <PunchRow key={item.id} caseId={caseData.id} item={item} run={run} onTick={() => setTicked((current) => [...current, item.id])} />

  return (
    <section className="stack">
      <ErrorText message={error} reveal />
      <CaseRepairs caseData={caseData} onChanged={onChanged} />
      {caseData.acceptedAt && (
        <>
          <p className="notice">
            {caseData.acceptedBy} 已於 {formatNearDateTime(caseData.acceptedAt)} 簽認驗收完成
          </p>
          {caseData.acceptanceSigned && <SignatureImage src={signatureUrl('acceptance', caseData.id)} name={caseData.acceptedBy} />}
        </>
      )}
      <h2 className="section-title">
        <span>
          缺失 {openCount > 0 && <span className="muted">{openCount} 項待改善</span>}
        </span>
      </h2>
      {waiting > 0 && <p className="notice notice--warning">師傅回報 {waiting} 項已改善，請到現場確認後按「確認已改善」。</p>}
      {!caseData.acceptedAt && acceptanceTodo?.token && waitedTooLong(acceptanceTodo.waitingDays) && (
        <ClientWaitReminder
          label="驗收簽名提醒"
          waiting={`${acceptanceTodo.fixedCount ? '缺失都改善完' : '驗收連結傳出'} ${acceptanceTodo.waitingDays} 天，業主還沒簽認驗收`}
          message={acceptanceReminderMessage(caseData, acceptanceTodo.fixedCount ?? 0, shareUrl(acceptanceTodo.token))}
          lastRemindedAt={acceptanceTodo.lastRemindedAt}
          remindCount={acceptanceTodo.remindCount}
          onRemind={() => void recordReminder()}
        />
      )}
      {adding && (
        <OpenedForm label="新增缺失">
          <PunchForm
            caseId={caseData.id}
            submitLabel="新增缺失"
            added={added}
            onCancel={() => setAdding(false)}
            onSubmit={async (input) => {
              const saved = await run(() => api.createPunchItem(caseData.id, input))
              setAdded((count) => count + (saved ? 1 : 0))
              return saved
            }}
          />
        </OpenedForm>
      )}
      {tradeGroups.length > 0 && (
        <div className="send-row" role="group" aria-label="把待改善的項目傳給師傅">
          <span className="muted">傳給</span>
          {tradeGroups.map((group) => {
            const who = `${group.tradeKey ? `${group.trade}師傅` : '師傅'}（${group.items.length}）`
            return (
              <button key={group.tradeKey} type="button" className="chip-link" aria-label={`傳給${who}`} onClick={() => handleDispatch(group.tradeKey)}>
                {who}
              </button>
            )
          })}
        </div>
      )}
      {dispatched && dispatchedGroup && (
        <ShareActions
          key={dispatched.token}
          reveal
          token={dispatched.token}
          title={`傳給${dispatched.crewName || (dispatchedGroup.tradeKey ? `${dispatchedGroup.trade}師傅` : '師傅')}`}
          message={punchMessage(caseData.name, caseData.address, dispatchedGroup, dispatched.crewName)}
          previewLabel="預覽師傅畫面"
          onClose={() => setDispatched(null)}
        />
      )}
      {loaded && items.length === 0 && !adding && <p className="empty">還沒有缺失。點交時逐項記下位置、問題和照片，改好再打勾。</p>}
      <PlanSpots caseId={caseData.id}>
        {listed.length > 0 && <ul className="group">{listed.map(row)}</ul>}
        {settled.length > 0 && (
          <details className="fold-list">
            <summary>已改善 {settled.length} 項</summary>
            <ul className="group">{settled.map(row)}</ul>
          </details>
        )}
      </PlanSpots>
      {!caseData.acceptedAt && !linkToken && (
        <button type="button" className="button button--secondary" onClick={() => handleLink()}>
          驗收連結給業主
        </button>
      )}
      {linkToken && (
        <ShareActions
          reveal
          token={linkToken}
          title="驗收連結"
          message={acceptanceMessage(caseData)}
          onShared={() => void run(() => api.recordShareLinkSent(linkToken))}
        />
      )}
      {!adding && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={startAdding}>
            新增缺失
          </button>
        </ActionBar>
      )}
    </section>
  )
}

type FormProps = {
  caseId: number
  initial?: PunchItemInput
  submitLabel: string
  added?: number
  onSubmit: (input: PunchItemInput) => Promise<boolean>
  onCancel?: () => void
  kept?: KeptForm<PunchItemInput>
}

const stayOpen = () => undefined

export function PunchForm({ caseId, initial = emptyInput, submitLabel, added, onSubmit, onCancel, kept }: FormProps) {
  const [opened, setOpened] = useState(kept?.initial ?? initial)
  const [input, setInput] = useState<PunchItemInput>(kept?.initial ?? initial)
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(kept?.waiting ?? 0)
  const [round, setRound] = useState(0)
  const form = useRef<HTMLFormElement>(null)

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSubmit({ ...input, description: input.description.trim() })
    setBusy(false)
    if (saved && added !== undefined) {
      const next = { ...emptyInput, location: input.location }
      setOpened(next)
      setInput(next)
      setRound((current) => current + 1)
    }
    return saved
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  const complete = photosPending === 0 && input.description.trim() !== ''
  useUnsavedEdit({ dirty: !kept && differs(input, opened), what: `缺失 ${input.description.trim()}`.trim(), save: async () => complete && !busy && store(), element: form })
  const close = useGuardedClose(form, onCancel ?? stayOpen)
  useEffect(() => kept?.keep(input, photosPending), [kept, input, photosPending])

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit}>
      {added !== undefined && added > 0 && (
        <p className="saved-line" role="status">
          ✓ 已記下 {added} 項，可以接著記下一項
        </p>
      )}
      <div className="grid-2">
        <label className="field">
          <span>位置</span>
          <input className="input" placeholder="例：主臥" value={input.location} onChange={(e) => setInput({ ...input, location: e.target.value })} />
        </label>
        <label className="field">
          <span>工種</span>
          <input className="input" placeholder="例：油漆" value={input.trade} onChange={(e) => setInput({ ...input, trade: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>缺失說明</span>
        <textarea className="input" rows={2} value={input.description} onChange={(e) => setInput({ ...input, description: e.target.value })} />
      </label>
      <PhotoUploader key={round} caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} onPendingChange={setPhotosPending} {...kept?.photos} />
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={close}>
            {added ? '完成' : '取消'}
          </button>
        )}
        <button type="submit" className="button button--primary" disabled={busy || !complete}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

type RowProps = {
  caseId: number
  item: PunchItem
  run: (action: () => Promise<unknown>) => Promise<boolean>
  onTick: () => void
}

function PunchRow({ caseId, item, run, onTick }: RowProps) {
  const [editing, setEditing] = useState(false)
  const fixed = item.status === 'fixed'
  const report = item.fixReport
  const reported = !fixed && report
  const { menu, confirm } = useRowMenu({
    subject: `缺失「${item.description}」`,
    actions: [{ label: '編輯', onSelect: () => setEditing(true) }],
    remove: {
      label: `缺失「${item.description}」`,
      consequence: `業主的驗收連結也不會再列出${report ? '，師傅回報的改善紀錄會一起刪除' : ''}。`,
      onDelete: deleteThenReload(run, () => api.deletePunchItem(item.id)),
    },
  })

  function mark(done: boolean) {
    onTick()
    void run(() => api.setPunchItemFixed(item.id, done))
  }

  if (editing) {
    return (
      <li className="group__item">
        <PunchForm
          caseId={caseId}
          initial={item}
          submitLabel="儲存"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const saved = await run(() => api.updatePunchItem(item.id, input))
            if (saved) {
              setEditing(false)
            }
            return saved
          }}
        />
      </li>
    )
  }

  return (
    <li id={punchAnchor(item.id)} className={`group__item punch-item${fixed ? ' punch-item--fixed' : ''}`}>
      <div className="row">
        <span className="group__title">{[item.location, item.trade].filter(Boolean).join('・') || '未填位置'}</span>
        <span className={`badge ${fixed ? 'badge--paid' : reported ? 'badge--replied' : 'badge--warning'}`}>
          {fixed ? '已改善' : reported ? '師傅回報已改善，待確認' : '待改善'}
        </span>
      </div>
      <p className="pre-wrap punch-item__text">{item.description}</p>
      {item.photoIds.length > 0 && (
        <div className="photo-grid">
          {item.photoIds.map((id) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt={`${item.location} 缺失照片`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {report && (
        <div className="stack">
          <p className="hint">
            {report.by} 於 {formatNearDateTime(report.at)} 回報已改善{report.note && `：${report.note}`}
          </p>
          {report.photoIds.length > 0 && (
            <div className="photo-grid">
              {report.photoIds.map((id) => (
                <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                  <img src={thumbUrl(photoUrl(id))} alt={`${item.location} 改善後照片`} loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
      {fixed && item.fixedAt && <p className="hint">{formatNearDate(item.fixedAt)} 改善完成</p>}
      <div className="card-foot">
        <button type="button" className={`button button--small ${reported ? 'button--primary' : 'button--secondary'}`} onClick={() => mark(!fixed)}>
          {fixed ? '重新列為待改善' : reported ? '確認已改善' : '已改善'}
        </button>
        {reported && (
          <button type="button" className="button button--secondary button--small" onClick={() => mark(false)}>
            退回請師傅再修
          </button>
        )}
        <PlanSpotLink kind="punch" id={item.id} name={`缺失 ${item.description}`} look="button" />
        {menu}
      </div>
      {confirm}
    </li>
  )
}

export default PunchTab
