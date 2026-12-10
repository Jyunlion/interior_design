import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Todo } from '../api/types.ts'
import { todayInTaipei } from '../lib/format.ts'
import { dueLabel, dueState } from '../lib/todos.ts'

function DueTodos() {
  const [todos, setTodos] = useState<Todo[]>([])
  const today = todayInTaipei()

  useEffect(() => {
    api
      .listDueTodos()
      .then(setTodos)
      .catch(() => setTodos([]))
  }, [])

  if (todos.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="到期的待辦">
      <h2 className="section-title">
        到期的待辦 <span className="muted">{todos.length} 項</span>
      </h2>
      <ul className="group">
        {todos.map((todo) => (
          <li key={todo.id}>
            <Link className="group__link" to={`/cases/${todo.caseId}`}>
              <span className="group__main">
                <span className="group__title">{todo.title}</span>
                <span className="muted">{todo.caseName}</span>
              </span>
              <span className={dueState(todo.dueOn, today) === 'overdue' ? 'text-danger' : 'text-warning'}>{dueLabel(todo.dueOn, today)}</span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default DueTodos
