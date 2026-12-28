import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { designBoardApi } from '../api/designBoard.ts'
import type { DesignBoardEntry } from '../api/types.ts'
import { errorMessage } from '../api/request.ts'
import AppNav from '../components/AppNav.tsx'
import DesignStageBar from '../components/case/DesignStageBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { recordTodoReminder } from '../lib/clientTodoReminders.ts'
import { remindedOnText } from '../lib/clientReminders.ts'
import { boardDeadline, boardGroups, boardHoldUp, boardMeanwhile, boardReminder, boardStep, boardWait } from '../lib/designBoard.ts'
import { todayInTaipei } from '../lib/format.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/design-board.css'

type RowProps = { entry: DesignBoardEntry; today: string; onReminded: () => void }

function BoardRow({ entry, today, onReminded }: RowProps) {
  const { case: caseData, stage, signed, waiting } = entry
  const step = boardStep(entry, today)
  const wait = boardWait(entry)
  const holdUp = boardHoldUp(entry, today)
  const deadline = boardDeadline(entry, today)
  const reminder = boardReminder(entry, today)
  const meanwhile = boardMeanwhile(entry)
  const [error, setError] = useState('')

  async function record() {
    if (!waiting) {
      return
    }
    try {
      await recordTodoReminder(caseData.id, waiting)
      setError('')
      onReminded()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <li className={`board-row board-row--${entry.group}`}>
      <Link className="board-row__main" to={step.to}>
        <span className="board-row__head">
          <strong className="board-row__name">{caseData.name}</strong>
          <span className={wait.late ? 'board-row__wait text-warning' : 'board-row__wait'}>{wait.text}</span>
        </span>
        {stage && <DesignStageBar stage={stage} />}
        <span className="board-row__step">
          <span>
            {signed && <span className="muted">已簽約 </span>}
            {step.text}
          </span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </span>
        {deadline && <span className={`board-row__deadline${deadline.late ? ' text-danger' : ''}`}>{deadline.text}</span>}
      </Link>
      {holdUp && (
        <Link className="board-row__held" to={holdUp.to}>
          {holdUp.text}
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </Link>
      )}
      {(reminder || meanwhile) && (
        <div className="board-row__foot">
          {meanwhile && (
            <Link className="board-row__meanwhile" to={meanwhile.to}>
              {meanwhile.text}
            </Link>
          )}
          {waiting?.lastRemindedAt && <span className="board-row__reminded">{remindedOnText(waiting.lastRemindedAt, waiting.remindCount)}</span>}
          {reminder && (
            <LineShareLink className={`button button--small ${reminder.due ? 'button--line' : 'button--secondary'}`} label={`LINE 提醒業主：${caseData.name}`} message={reminder.message} onShared={() => void record()}>
              LINE 提醒業主
            </LineShareLink>
          )}
        </div>
      )}
      <ErrorText message={error} />
    </li>
  )
}

const orderNotes = { holds_up: '開工近的在前', designer: '7 天內有期限的在前，再來是放最久的', client: '7 天內有期限的在前，再來是等最久的' }

function Board({ entries, onReminded }: { entries: DesignBoardEntry[]; onReminded: () => void }) {
  const today = todayInTaipei()
  if (entries.length === 0) {
    return <p className="empty">沒有設計中的案件。新增案件後，還沒簽約的都會列在這裡。</p>
  }
  return boardGroups(entries).map(({ key, title, entries: listed }) => (
    <section key={key} className="stack" aria-label={title}>
      <h2 className="section-title board-title">
        {title} {listed.length} 案{listed.length > 1 && <span className="muted">{orderNotes[key]}</span>}
      </h2>
      <ul className="group board-rows">
        {listed.map((entry) => (
          <BoardRow key={entry.case.id} entry={entry} today={today} onReminded={onReminded} />
        ))}
      </ul>
    </section>
  ))
}

function DesignBoardPage() {
  const { back = '/' } = (useLocation().state as { back?: string } | null) ?? {}
  const board = useLoaded('design-board', designBoardApi.load)
  return (
    <main className="page page--with-bar page--wide">
      <PageHeader title="設計中的案件" backTo={back} />
      {board.value ? (
        <Board entries={board.value.cases} onReminded={board.reload} />
      ) : board.phase === 'failed' ? (
        <LoadRetryNotice text={`設計中的案件沒載入。${board.error}`} onRetry={board.reload} />
      ) : (
        <p className="muted">載入中…</p>
      )}
      <AppNav />
    </main>
  )
}

export default DesignBoardPage
