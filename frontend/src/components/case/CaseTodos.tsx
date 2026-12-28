import { Suspense, useCallback, useEffect, useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import type { Todo } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { dueTodoAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { bulkResultMessage } from '../../lib/todoBulkResult.ts'
import { ackLabel, caseTodosAnchor, clientDoneLabel, dueLabel, dueState, type DueState } from '../../lib/todos.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import ErrorText from '../ErrorText.tsx'
import { TodoTemplateSheet } from './lazyTabs.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { casePageApi } from '../../api/casePage.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { addDays } from '../../lib/dateText.ts'

const dueClass: Record<DueState, string> = {
  overdue: 'text-danger',
  today: 'text-warning',
  upcoming: 'muted',
  none: 'muted',
}

type Props = {
  caseId: number
  refresh?: number
  startOn?: string
  finishOn?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onChanged?: () => void
  onAlerts?: ReportCaseAlerts
}

function CaseTodos({ caseId, refresh = 0, startOn = '', finishOn = '', open: listed = true, onOpenChange, onChanged, onAlerts }: Props) {
  const [todos, setTodos] = useState<Todo[]>([])
  const [loaded, setLoaded] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [adding, setAdding] = useState(false)
  const [applying, setApplying] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [acking, setAcking] = useState<number[]>([])
  const today = todayInTaipei()

  const startRequest = useLatestRequest()

  const load = useCallback(() => {
    const isLatest = startRequest()
    casePageApi
      .listTodos(caseId)
      .then((result) => {
        if (isLatest()) {
          setTodos(result)
          setLoaded(true)
        }
      })
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
  }, [caseId, startRequest])

  useEffect(load, [load, refresh])
  useWhenRecorded(caseId, load)
  useEffect(() => onAlerts?.(caseTodosAnchor, dueTodoAlerts(todos, today)), [todos, today, onAlerts])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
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

  const stopAcking = (id: number) => setAcking((current) => current.filter((other) => other !== id))

  const open = todos.filter((todo) => !todo.doneAt)
  const done = todos.filter((todo) => todo.doneAt)
  const shown = showDone ? [...open, ...done] : open
  const count = open.length > 0 && <span className="muted">{open.length} 項</span>

  return (
    <section id={caseTodosAnchor} className="todos stack" aria-label="待辦">
      <div className="row">
        <h2 className="section-title todos__title">
          {onOpenChange && todos.length > 0 ? (
            <button type="button" className="todos__toggle" aria-expanded={listed} onClick={() => onOpenChange(!listed)}>
              待辦{count}
              <span aria-hidden="true">{listed ? '▴' : '▾'}</span>
            </button>
          ) : (
            <>待辦{count}</>
          )}
        </h2>
        {loaded && !adding && (
          <span className="todos__actions">
            {(listed || todos.length === 0) && (
              <button
                type="button"
                className="button button--quiet button--small"
                onClick={() => {
                  setNotice('')
                  onOpenChange?.(true)
                  setApplying(true)
                }}
              >
                套用範本
              </button>
            )}
            <button
              type="button"
              className="button button--quiet button--small"
              onClick={() => {
                onOpenChange?.(true)
                setAdding(true)
              }}
            >
              ＋ 新增待辦
            </button>
          </span>
        )}
      </div>
      <ErrorText message={error} />
      {notice && (
        <p className="muted" role="status">
          {notice}
        </p>
      )}
      {applying && (
        <Suspense>
          <TodoTemplateSheet
            caseId={caseId}
            startOn={startOn}
            finishOn={finishOn}
            todos={todos}
            onClose={() => setApplying(false)}
            onAdded={(result) => {
              setApplying(false)
              setNotice(bulkResultMessage(result.added.length, result.skipped))
              setError('')
              load()
              if (result.added.length > 0) {
                onChanged?.()
              }
            }}
          />
        </Suspense>
      )}
      {shown.length > 0 && (
        <ul className="todo-list" hidden={!listed}>
          {shown.map((todo) => (
            <li key={todo.id} className={`todo${todo.doneAt ? ' todo--done' : ''}${acking.includes(todo.id) ? ' todo--acking' : ''}`}>
              <label className="checkbox todo__check">
                <input type="checkbox" checked={Boolean(todo.doneAt)} onChange={(e) => run(() => casePageApi.setTodoDone(todo.id, e.target.checked))} />
                <span className="todo__text">
                  <span className="todo__title">{todo.title}</span>
                  {todo.forClient && !todo.clientDoneBy && <span className="todo__client">給業主・進度連結「待您處理」</span>}
                  {todo.clientDoneBy && <span className="todo__client todo__client--done">{clientDoneLabel(todo)}</span>}
                  {todo.clientReply && <span className="todo__client">「{todo.clientReply}」</span>}
                  {todo.clientPhotoIds.length > 0 && (
                    <span className="photo-grid todo__photos">
                      {todo.clientPhotoIds.map((id, index) => (
                        <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
                          <img src={thumbUrl(photoUrl(id))} alt={`業主附的照片 ${index + 1}：${todo.title}`} loading="lazy" />
                        </a>
                      ))}
                    </span>
                  )}
                  {todo.designerAckAt && <span className="todo__client">{ackLabel(todo)}</span>}
                </span>
              </label>
              {!todo.doneAt && todo.dueOn && <span className={`todo__due ${dueClass[dueState(todo.dueOn, today)]}`}>{dueLabel(todo.dueOn, today)}</span>}
              {!todo.doneAt && (
                <button
                  type="button"
                  className="button button--quiet button--small"
                  aria-label={`${todo.forClient ? '收回' : '給業主'}：${todo.title}`}
                  onClick={() => run(() => casePageApi.updateTodo(todo.id, { title: todo.title, dueOn: todo.dueOn, forClient: !todo.forClient }))}
                >
                  {todo.forClient ? '收回' : '給業主'}
                </button>
              )}
              {todo.clientDoneBy && !todo.designerAckAt && !acking.includes(todo.id) && (
                <button type="button" className="button button--secondary button--small" aria-label={`收到：${todo.title}`} onClick={() => setAcking([...acking, todo.id])}>
                  收到
                </button>
              )}
              <ProposalDelete
                label={`待辦「${todo.title}」`}
                action="刪除"
                actionLabel={`刪除待辦：${todo.title}`}
                consequence={todo.clientDoneBy ? '業主回覆的內容也會一起刪除。' : todo.forClient ? '業主的進度連結也不會再列出。' : ''}
                onDelete={deleteThenReload(run, () => casePageApi.deleteTodo(todo.id))}
              />
              {acking.includes(todo.id) && (
                <AckForm
                  title={todo.title}
                  onCancel={() => stopAcking(todo.id)}
                  onSubmit={async (note) => {
                    if (await run(() => casePageApi.acknowledgeTodo(todo.id, { note }))) {
                      stopAcking(todo.id)
                    }
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <TodoForm
          today={today}
          onCancel={() => setAdding(false)}
          onSubmit={async (title, dueOn, forClient) => {
            const saved = await run(() => casePageApi.createTodo(caseId, { title, dueOn, forClient }))
            if (saved) {
              setAdding(false)
            }
            return saved
          }}
        />
      )}
      {listed && done.length > 0 && (
        <button type="button" className="button button--quiet button--small" onClick={() => setShowDone(!showDone)}>
          {showDone ? '隱藏已完成' : `顯示已完成（${done.length}）`}
        </button>
      )}
    </section>
  )
}

const maxAckNote = 100

function AckForm({ title, onSubmit, onCancel }: { title: string; onSubmit: (note: string) => Promise<void>; onCancel: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const { form } = useKeepTyping({ value: note, what: `「${title}」給業主的一句話` })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    await onSubmit(note.trim())
    setBusy(false)
  }

  return (
    <form ref={form} className="todo__ack-form stack" onSubmit={handleSubmit}>
      <input
        autoFocus
        className="input"
        aria-label={`給業主的一句話（選填）：${title}`}
        placeholder="例：B 款下週叫貨（選填）"
        maxLength={maxAckNote}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <p className="muted">業主會在進度連結看到「設計師已收到」{note.trim() && '和這句話'}</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          送出收到
        </button>
      </div>
    </form>
  )
}

export type TodoDraft = { title: string; dueOn: string; forClient: boolean }

type FormProps = {
  today: string
  onSubmit: (title: string, dueOn: string, forClient: boolean) => Promise<boolean>
  onCancel?: () => void
  submitLabel?: string
  kept?: KeptForm<TodoDraft>
}

export function TodoForm({ today, onSubmit, onCancel, submitLabel = '加入待辦', kept }: FormProps) {
  const [title, setTitle] = useState(kept?.initial?.title ?? '')
  const [dueOn, setDueOn] = useState(kept?.initial?.dueOn ?? '')
  const [forClient, setForClient] = useState(kept?.initial?.forClient ?? false)
  const [busy, setBusy] = useState(false)
  const shortcuts = [
    { label: '今天', value: today },
    { label: '明天', value: addDays(today, 1) },
    { label: '下週', value: addDays(today, 7) },
  ]

  async function store(): Promise<boolean> {
    if (!title.trim()) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit(title, dueOn, forClient)
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: kept ? null : [title, dueOn, forClient], what: title.trim() ? `待辦「${title.trim()}」` : '新增待辦', save: store })
  useEffect(() => kept?.keep({ title, dueOn, forClient }), [kept, title, dueOn, forClient])

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <input
        autoFocus
        className="input"
        aria-label="新增待辦"
        placeholder="例：問業主磁磚顏色"
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="todo-add__row">
        <span className="muted">到期</span>
        {shortcuts.map((shortcut) => (
          <button
            key={shortcut.label}
            type="button"
            className={`chip-link${dueOn === shortcut.value ? ' chip-link--active' : ''}`}
            aria-pressed={dueOn === shortcut.value}
            onClick={() => setDueOn(dueOn === shortcut.value ? '' : shortcut.value)}
          >
            {shortcut.label}
          </button>
        ))}
        <input className="input todo-add__date" type="date" aria-label="到期日（選填）" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={forClient} onChange={(e) => setForClient(e.target.checked)} />
        <span>給業主：顯示在進度連結「待您處理」，業主可按「我完成了」</span>
      </label>
      {forClient && <p className="muted">業主看得到標題和到期日，例：請挑選浴室磁磚花色</p>}
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" className="button button--primary" disabled={busy || !title.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export default CaseTodos
