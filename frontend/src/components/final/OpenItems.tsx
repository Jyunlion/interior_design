import { useState } from 'react'
import { Link } from 'react-router'
import type { Case, CaseClientTodo, OpenFinalItem } from '../../api/types.ts'
import { recordTodoReminder, todoReminderMessage } from '../../lib/clientTodoReminders.ts'
import { gapScreen, neededText, type OpenGroup } from '../../lib/finalDesign.ts'
import { todayInTaipei } from '../../lib/format.ts'
import type { ListEntry } from '../../lib/listEntry.ts'
import { countItems, designerRow, soonAndLater, todoOf, waitingRow } from '../../lib/openFinal.ts'
import ReadinessGapRow from '../case/ReadinessGapRow.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import { errorMessage } from '../../api/request.ts'
import UndecidedRows from './UndecidedRows.tsx'

type Around = { caseData: Case; todos: CaseClientTodo[]; from: ListEntry; onChanged: () => void }

type Owner = 'client' | 'designer'

const ownerNames: Record<Owner, string> = { client: '等業主', designer: '換你' }

function WaitingRow({ caseData, todo, gap, from, onChanged }: Around & { gap: OpenFinalItem; todo: CaseClientTodo }) {
  const [error, setError] = useState('')
  const { title, note } = waitingRow(gap, todo, todayInTaipei())

  async function record() {
    try {
      await recordTodoReminder(caseData.id, todo)
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <li className="crew-readiness__gap">
      <div className="crew-readiness__line">
        <Link className="crew-readiness__text final-open__screen" to={gapScreen(caseData.id, gap, from)}>
          <span className="final-row__title">{title}</span>
          <span className="final-row__note">{note}</span>
        </Link>
        <LineShareLink className="button button--quiet button--small" label={`LINE 提醒業主：${title}`} message={todoReminderMessage(caseData, todo)} onShared={() => void record()}>
          提醒
        </LineShareLink>
      </div>
      <UndecidedRows caseId={caseData.id} gap={gap} />
      <ErrorText message={error} />
    </li>
  )
}

function CrewSection({ owner, group: { crew, items }, ...around }: Around & { owner: Owner; group: OpenGroup }) {
  const { caseData, todos, from, onChanged } = around
  const needed = neededText(crew, todayInTaipei())
  return (
    <section className="final-open" aria-label={needed}>
      <h4>{needed}</h4>
      <ul>
        {items.map((gap) => {
          const todo = todoOf(gap, todos)
          const key = `${gap.kind}-${gap.id ?? 0}`
          return owner === 'client' && todo ? (
            <WaitingRow key={key} {...around} todo={todo} gap={gap} />
          ) : (
            <ReadinessGapRow
              key={key}
              caseData={caseData}
              assignmentId={crew?.assignmentId ?? 0}
              gap={gap}
              startsOn={crew?.startsOn ?? ''}
              screen={gapScreen(caseData.id, gap, from)}
              row={designerRow(gap, todo, caseData.summary)}
              onChanged={onChanged}
            >
              <UndecidedRows caseId={caseData.id} gap={gap} />
            </ReadinessGapRow>
          )
        })}
      </ul>
    </section>
  )
}

function OpenItems({ owner, items, ...around }: Around & { owner: Owner; items: OpenFinalItem[] }) {
  if (items.length === 0) {
    return null
  }
  const { soon, later } = soonAndLater(items, todayInTaipei())
  const sections = (groups: OpenGroup[]) => groups.map((group) => <CrewSection key={group.crew?.assignmentId ?? 0} {...around} owner={owner} group={group} />)
  const id = `final-${owner}`
  return (
    <section className="final-owner" aria-labelledby={id}>
      <h3 id={id}>
        {ownerNames[owner]} <span className="muted">{items.length} 件</span>
      </h3>
      <div className={`final-owner__card final-owner__card--${owner}`}>
        {sections(soon)}
        {later.length > 0 && (
          <details className="final-later">
            <summary>
              之後還有 {countItems(later)} 件
            </summary>
            {sections(later)}
          </details>
        )}
      </div>
    </section>
  )
}

export default OpenItems
