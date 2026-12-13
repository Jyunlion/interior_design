import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { Todo } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { addDays } from '../../lib/schedule.ts'
import { missingTitles, todoTemplates, type TodoTemplate } from '../../lib/todoTemplates.ts'
import { dueLabel, dueState, type DueState } from '../../lib/todos.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import ErrorText from '../ErrorText.tsx'

const dueClass: Record<DueState, string> = {
  overdue: 'text-danger',
  today: 'text-warning',
  upcoming: 'muted',
  none: 'muted',
}

function CaseTodos({ caseId }: { caseId: number }) {
  const [todos, setTodos] = useState<Todo[]>([])
  const [loaded, setLoaded] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const today = todayInTaipei()

  const startRequest = useLatestRequest()

  const load = useCallback(() => {
    const isLatest = startRequest()
    api
      .listTodos(caseId)
      .then((result) => {
        if (isLatest()) {
          setTodos(result)
          setLoaded(true)
        }
      })
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
  }, [caseId, startRequest])

  useEffect(load, [load])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      setError('')
      load()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function addTemplate(template: TodoTemplate) {
    const titles = missingTitles(template, todos.map((todo) => todo.title))
    await run(async () => {
      for (const title of titles) {
        await api.createTodo(caseId, { title, dueOn: '' })
      }
    })
    setAdding(false)
  }

  const open = todos.filter((todo) => !todo.doneAt)
  const done = todos.filter((todo) => todo.doneAt)
  const shown = showDone ? [...open, ...done] : open

  return (
    <section className="todos stack" aria-label="待辦">
      <div className="row">
        <h2 className="section-title todos__title">
          待辦{open.length > 0 && <span className="muted">{open.length} 項</span>}
        </h2>
        {loaded && !adding && (
          <button type="button" className="button button--quiet button--small" onClick={() => setAdding(true)}>
            ＋ 新增待辦
          </button>
        )}
      </div>
      <ErrorText message={error} />
      {shown.length > 0 && (
        <ul className="todo-list">
          {shown.map((todo) => (
            <li key={todo.id} className={`todo${todo.doneAt ? ' todo--done' : ''}`}>
              <label className="checkbox todo__check">
                <input type="checkbox" checked={Boolean(todo.doneAt)} onChange={(e) => run(() => api.setTodoDone(todo.id, e.target.checked))} />
                <span className="todo__title">{todo.title}</span>
              </label>
              {!todo.doneAt && todo.dueOn && <span className={`todo__due ${dueClass[dueState(todo.dueOn, today)]}`}>{dueLabel(todo.dueOn, today)}</span>}
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除待辦：${todo.title}`}
                onClick={() => run(() => api.deleteTodo(todo.id))}
              >
                刪除
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <TodoForm
          today={today}
          onTemplate={addTemplate}
          onCancel={() => setAdding(false)}
          onSubmit={async (title, dueOn) => {
            const saved = await run(() => api.createTodo(caseId, { title, dueOn }))
            if (saved) {
              setAdding(false)
            }
          }}
        />
      )}
      {done.length > 0 && (
        <button type="button" className="button button--quiet button--small" onClick={() => setShowDone(!showDone)}>
          {showDone ? '隱藏已完成' : `顯示已完成（${done.length}）`}
        </button>
      )}
    </section>
  )
}

type FormProps = {
  today: string
  onTemplate: (template: TodoTemplate) => Promise<void>
  onSubmit: (title: string, dueOn: string) => Promise<void>
  onCancel: () => void
}

function TodoForm({ today, onTemplate, onSubmit, onCancel }: FormProps) {
  const [title, setTitle] = useState('')
  const [dueOn, setDueOn] = useState('')
  const [busy, setBusy] = useState(false)
  const shortcuts = [
    { label: '今天', value: today },
    { label: '明天', value: addDays(today, 1) },
    { label: '下週', value: addDays(today, 7) },
  ]

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    await onSubmit(title, dueOn)
    setBusy(false)
  }

  return (
    <form className="card stack" onSubmit={handleSubmit}>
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
      <div className="todo-add__row">
        <span className="muted">常用清單</span>
        {todoTemplates.map((template) => (
          <button key={template.key} type="button" className="chip-link" disabled={busy} onClick={() => onTemplate(template)}>
            ＋ {template.label}（{template.titles.length} 項）
          </button>
        ))}
      </div>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !title.trim()}>
          加入待辦
        </button>
      </div>
    </form>
  )
}

export default CaseTodos
