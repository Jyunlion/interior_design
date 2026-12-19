import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Todo, TodoBulkResult, TodoTemplate } from '../../api/types.ts'
import { openTitles } from '../../lib/todoTemplates.ts'
import ErrorText from '../ErrorText.tsx'

type Props = {
  caseId: number
  todos: Todo[]
  onAdded: (result: TodoBulkResult) => void
  onClose: () => void
}

const assignees = [
  { forClient: true, label: '業主' },
  { forClient: false, label: '自己' },
]

function TodoTemplateSheet({ caseId, todos, onAdded, onClose }: Props) {
  const [templates, setTemplates] = useState<TodoTemplate[] | null>(null)
  const [chosen, setChosen] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [forClient, setForClient] = useState(true)
  const [dueOn, setDueOn] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const present = openTitles(todos)
  const template = templates?.[chosen]

  function choose(list: TodoTemplate[], index: number) {
    setChosen(index)
    setSelected(new Set(list[index]?.items ?? []))
    setForClient(list[index]?.forClient ?? true)
  }

  useEffect(() => {
    api
      .listTodoTemplates()
      .then((list) => {
        setTemplates(list)
        setSelected(new Set(list[0]?.items ?? []))
        setForClient(list[0]?.forClient ?? true)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function toggle(item: string, checked: boolean) {
    const next = new Set(selected)
    if (checked) {
      next.add(item)
    } else {
      next.delete(item)
    }
    setSelected(next)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!template) {
      return
    }
    setBusy(true)
    try {
      const titles = template.items.filter((item) => selected.has(item))
      onAdded(await api.createTodos(caseId, { titles, dueOn, forClient }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉套用範本" onClick={onClose} />
      <form className="sheet" role="dialog" aria-modal="true" aria-label="套用範本" onSubmit={submit}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">套用範本</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            取消
          </button>
        </div>
        {templates === null && !error && <p className="muted">載入中…</p>}
        {templates?.length === 0 && <p className="muted">還沒有待辦範本。</p>}
        {templates && templates.length > 0 && template && (
          <>
            <div className="unit-picks" role="group" aria-label="範本">
              {templates.map((option, index) => (
                <button
                  key={option.name}
                  type="button"
                  className={`chip-link${index === chosen ? ' chip-link--active' : ''}`}
                  aria-pressed={index === chosen}
                  onClick={() => choose(templates, index)}
                >
                  {option.name}（{option.items.length} 項）
                </button>
              ))}
            </div>
            <ul className="group">
              {template.items.map((item) => (
                <li key={item} className="group__item">
                  <label className="checkbox">
                    <input type="checkbox" checked={selected.has(item)} onChange={(event) => toggle(item, event.target.checked)} />
                    <span>
                      {item}
                      {present.has(item) && <span className="muted">（已在待辦，會略過）</span>}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="field">
              <span>交辦給</span>
              <div className="segmented segmented--4" role="group" aria-label="交辦給">
                {assignees.map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    className={`segmented__option${forClient === option.forClient ? ' segmented__option--active' : ''}`}
                    aria-pressed={forClient === option.forClient}
                    onClick={() => setForClient(option.forClient)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            {forClient && <p className="hint">業主會在進度連結「待您處理」看到這些項目與到期日，可按「我完成了」。</p>}
            <label className="field">
              <span>到期日（選填，全部套用）</span>
              <input className="input" type="date" value={dueOn} onChange={(event) => setDueOn(event.target.value)} />
            </label>
          </>
        )}
        <ErrorText message={error} />
        {template && (
          <button type="submit" className="button button--primary button--block" disabled={busy || selected.size === 0}>
            加入 {selected.size} 項
          </button>
        )}
        <Link className="button button--quiet button--block" to="/studio/todo-templates">
          編輯範本
        </Link>
      </form>
    </>
  )
}

export default TodoTemplateSheet
