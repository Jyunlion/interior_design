import type { ClientTodo } from '../../api/types.ts'
import { clientTodoDueText, isExpired } from '../../lib/clientTodoList.ts'
import ClientTodoRow from './ClientTodoRow.tsx'
import DocumentLink from './DocumentLink.tsx'

function ExpiredDocument({ todo }: { todo: ClientTodo }) {
  return (
    <div className="group__item client-waiting__item">
      <span className="group__title">{todo.label ?? todo.title}</span>
      <span>{clientTodoDueText(todo)}</span>
      {todo.token && (
        <DocumentLink className="button button--secondary button--small no-print" token={todo.token} from="todo" asking>
          先問設計師
        </DocumentLink>
      )}
    </div>
  )
}

function WaitingForDesigner({ todos }: { todos: ClientTodo[] }) {
  if (todos.length === 0) {
    return null
  }
  return (
    <section className="client-waiting" aria-labelledby="client-waiting-title">
      <h3 id="client-waiting-title">等設計師</h3>
      <ul className="group">
        {todos.map((todo, index) => (
          <li key={`${todo.kind}-${todo.token ?? index}`}>{isExpired(todo) ? <ExpiredDocument todo={todo} /> : <ClientTodoRow todo={todo} />}</li>
        ))}
      </ul>
    </section>
  )
}

export default WaitingForDesigner
