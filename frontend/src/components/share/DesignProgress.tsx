import type { ClientTodo, DesignDateChange, ShareDesignStep } from '../../api/types.ts'
import { clientTodoActions } from '../../lib/clientTodoActions.ts'
import { clientStepDate, currentStepIndex } from '../../lib/designSchedule.ts'
import DesignDateChanges from './DesignDateChanges.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/design-schedule.css'

type Props = UpdateProps & { steps: ShareDesignStep[]; changes: DesignDateChange[]; todos: ClientTodo[]; today: string }

function NeededFromClient({ todos }: { todos: ClientTodo[] }) {
  if (todos.length === 0) {
    return <p className="muted">目前沒有需要您處理的事。</p>
  }
  const [first] = todos
  const more = todos.length > 1 ? `，另有 ${todos.length - 1} 件` : ''
  return (
    <a className="design-progress__need" href={first.token && todos.length === 1 ? `/s/${first.token}` : '#client-todos-title'}>
      <span>
        需要您：{first.kind === 'task' ? first.title : clientTodoActions[first.kind]}
        {more}
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </a>
  )
}

function DesignProgress({ token, steps, changes, todos, today, onUpdated }: Props) {
  const current = currentStepIndex(steps)
  return (
    <section className="card design-progress" aria-labelledby="design-progress-title">
      <h2 id="design-progress-title">設計進度</h2>
      <p className="design-progress__headline">{current < 0 ? '設計都完成了，接著準備開工' : `目前：${steps[current].name}`}</p>
      <DesignDateChanges token={token} changes={changes} onUpdated={onUpdated} />
      <NeededFromClient todos={todos} />
      <ol className="design-progress__steps">
        {steps.map((step, index) => (
          <li
            key={`${index}-${step.name}`}
            className={`design-progress__step${step.done ? ' design-progress__step--done' : ''}${index === current ? ' design-progress__step--current' : ''}`}
            aria-current={index === current ? 'step' : undefined}
          >
            <span className="design-progress__name">{step.name}</span>
            <span className="design-progress__date">{clientStepDate(step, today)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default DesignProgress
