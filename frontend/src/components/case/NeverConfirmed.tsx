import { Link } from 'react-router'
import type { CaseClientTodo } from '../../api/types.ts'
import { clientTodoPath } from '../../lib/clientTodoPath.ts'
import { clientTodoActions, clientTodoDetail } from '../../lib/clientTodoText.ts'
import '../../styles/list-cards.css'

type Props = { caseId: number; todos?: CaseClientTodo[] }

function NeverConfirmed({ caseId, todos = [] }: Props) {
  if (todos.length === 0) {
    return null
  }
  return (
    <details className="fold-list">
      <summary>業主到驗收都沒確認的 {todos.length} 件</summary>
      <ul className="group">
        {todos.map((todo) => (
          <li key={`${todo.kind}-${todo.targetId}`}>
            <Link className="group__link" to={clientTodoPath(caseId, todo) ?? `/cases/${caseId}`}>
              <span className="group__main">
                <span className="group__title">{clientTodoActions[todo.kind]}</span>
                <span className="muted">{[clientTodoDetail(todo), todo.unsent && '沒傳給業主'].filter(Boolean).join('・')}</span>
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}

export default NeverConfirmed
