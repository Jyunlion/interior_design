import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { api, errorMessage, photoUrl, signatureUrl, thumbUrl } from '../../api/client.ts'
import SignatureImage from '../SignatureImage.tsx'
import type { Case, CaseClientTodo, PunchDispatch, PunchItem, PunchItemInput } from '../../api/types.ts'
import { acceptanceMessage } from '../../lib/clientMessages.ts'
import { acceptanceReminderMessage, waitedTooLong } from '../../lib/clientReminders.ts'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import { awaitingConfirmation, openItemsByTrade, punchMessage } from '../../lib/punch.ts'
import { shareUrl } from '../../lib/share.ts'
import { differs, useGuardedSend, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import ShareActions from '../ShareActions.tsx'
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

  const startRequest = useLatestRequest()

  const load = useCallback(() => {
    const isLatest = startRequest()
    api
      .listPunchItems(caseData.id)
      .then((result) => {
        if (isLatest()) {
          setItems(result)
          setLoaded(true)
        }
      })
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
    api
      .clientTodos(caseData.id)
      .then((todos) => isLatest() && setAcceptanceTodo(todos.find((todo) => todo.kind === 'acceptance') ?? null))
      .catch(() => isLatest() && setAcceptanceTodo(null))
  }, [caseData.id, startRequest])

  useEffect(load, [load])

  const refresh = () => {
    load()
    onChanged()
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      setError('')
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
  const tradeGroups = openItemsByTrade(items)
  const dispatchedGroup = dispatched && tradeGroups.find((group) => group.tradeKey === dispatched.tradeKey)
  const waiting = awaitingConfirmation(items).length

  return (
    <section className="stack">
      <ErrorText message={error} />
      <CaseRepairs caseData={caseData} onChanged={onChanged} />
      {waiting > 0 && <p className="notice notice--warning">師傅回報 {waiting} 項已改善，請到現場確認後按「確認已改善」。</p>}
      {caseData.acceptedAt ? (
        <>
          <p className="notice">
            {caseData.acceptedBy} 已於 {formatDateTime(caseData.acceptedAt)} 簽認驗收完成
          </p>
          {caseData.acceptanceSigned && <SignatureImage src={signatureUrl('acceptance', caseData.id)} name={caseData.acceptedBy} />}
        </>
      ) : (
        loaded && (
          <p className="hint">
            {openCount > 0 ? `還有 ${openCount} 項待改善。` : '目前沒有待改善的缺失。'}
            全部改好後，業主在驗收連結簽認。
          </p>
        )
      )}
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
      {!caseData.acceptedAt && !linkToken && (
        <button type="button" className="button button--secondary button--small" onClick={() => handleLink()}>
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
      {tradeGroups.length > 0 && (
        <div className="stack">
          <p className="hint">把待改善的項目傳給師傅</p>
          <div className="button-row">
            {tradeGroups.map((group) => (
              <button key={group.tradeKey} type="button" className="button button--line button--small" onClick={() => handleDispatch(group.tradeKey)}>
                傳給{group.tradeKey ? `${group.trade}師傅` : '師傅'}（{group.items.length}）
              </button>
            ))}
          </div>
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
        />
      )}
      <PunchForm
        caseId={caseData.id}
        submitLabel="新增缺失"
        onSubmit={(input) => run(() => api.createPunchItem(caseData.id, input))}
      />
      {loaded && items.length === 0 && <p className="empty">還沒有缺失。點交時逐項記下位置、問題和照片，改好再打勾。</p>}
      {items.length > 0 && (
        <ul className="group">
          {items.map((item) => (
            <PunchRow key={item.id} caseId={caseData.id} item={item} run={run} />
          ))}
        </ul>
      )}
    </section>
  )
}

type FormProps = {
  caseId: number
  initial?: PunchItemInput
  submitLabel: string
  onSubmit: (input: PunchItemInput) => Promise<boolean>
  onCancel?: () => void
}

function PunchForm({ caseId, initial = emptyInput, submitLabel, onSubmit, onCancel }: FormProps) {
  const [input, setInput] = useState<PunchItemInput>(initial)
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [round, setRound] = useState(0)
  const form = useRef<HTMLFormElement>(null)

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSubmit({ ...input, description: input.description.trim() })
    setBusy(false)
    if (saved && !onCancel) {
      setInput(emptyInput)
      setRound((current) => current + 1)
    }
    return saved
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  const complete = photosPending === 0 && input.description.trim() !== ''
  useUnsavedEdit({ dirty: differs(input, initial), what: `缺失 ${input.description.trim()}`.trim(), save: async () => complete && !busy && store(), element: form })

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit}>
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
      <PhotoUploader key={round} caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} onPendingChange={setPhotosPending} />
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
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
}

function PunchRow({ caseId, item, run }: RowProps) {
  const [editing, setEditing] = useState(false)
  const fixed = item.status === 'fixed'
  const report = item.fixReport
  const reported = !fixed && report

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
    <li className={`group__item punch-item${fixed ? ' punch-item--fixed' : ''}`}>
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
            {report.by} 於 {formatDateTime(report.at)} 回報已改善{report.note && `：${report.note}`}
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
      {fixed && item.fixedAt && <p className="hint">{formatDate(item.fixedAt)} 改善完成</p>}
      <div className="button-row">
        <button
          type="button"
          className={`button button--small ${fixed ? 'button--secondary' : 'button--primary'}`}
          onClick={() => run(() => api.setPunchItemFixed(item.id, !fixed))}
        >
          {fixed ? '重新列為待改善' : reported ? '確認已改善' : '已改善'}
        </button>
        {reported && (
          <button type="button" className="button button--secondary button--small" onClick={() => run(() => api.setPunchItemFixed(item.id, false))}>
            退回請師傅再修
          </button>
        )}
        <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
          編輯
        </button>
        <ProposalDelete
          label={`缺失「${item.description}」`}
          action="刪除"
          consequence={`業主的驗收連結也不會再列出${report ? '，師傅回報的改善紀錄會一起刪除' : ''}。`}
          onDelete={deleteThenReload(run, () => api.deletePunchItem(item.id))}
        />
      </div>
    </li>
  )
}

export default PunchTab
