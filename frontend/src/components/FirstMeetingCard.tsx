import { useId, useState } from 'react'
import type { FirstMeetingAnswer } from '../api/types.ts'
import {
  answerText, budgetChoices, hasAnswer, type KnownAnswer, maxMeetingNote, type MeetingQuestion, peopleOf, questionId, readArea, toggledPick, withPeople,
} from '../lib/firstMeeting.ts'
import { formatBudget, maxBudgetTextLength, readIntakeBudget } from '../lib/intakeBudget.ts'
import { householdOptions } from '../lib/intakeLifestyle.ts'
import PeopleStepper from './PeopleStepper.tsx'

const alwaysWrites = ['spaces', 'problems']

type FieldProps = { question: MeetingQuestion; answer: FirstMeetingAnswer; onAnswer: (answer: FirstMeetingAnswer) => void }

function ValueField({ question: { kind, ask }, answer, onAnswer }: FieldProps) {
  const typed = (value: string) => onAnswer({ ...answer, value })
  switch (kind) {
    case 'people': {
      const people = peopleOf(answer)
      return householdOptions.map(({ key, label }) => <PeopleStepper key={key} label={label} count={people[key]} onChange={(count) => onAnswer(withPeople(answer, key, count))} />)
    }
    case 'budget': {
      const read = answer.value ? readIntakeBudget(answer.value) : null
      return (
        <>
          <input className="input" aria-label={ask} maxLength={maxBudgetTextLength} placeholder="自己打，例：120-150 萬" value={answer.value} onChange={(event) => typed(event.target.value)} />
          {read && read.budget > 0 && <p className="hint">{formatBudget(read.budget)}</p>}
        </>
      )
    }
    case 'area':
      return (
        <>
          <div className="ask-card__area">
            <input className="input" inputMode="decimal" aria-label={ask} maxLength={8} value={answer.value} onChange={(event) => typed(event.target.value)} />
            <span>坪</span>
          </div>
          {readArea(answer.value) === null && <p className="hint">請填數字，例如 28</p>}
        </>
      )
    case 'date':
      return <input className="input" type="date" aria-label={ask} value={answer.value} onChange={(event) => typed(event.target.value)} />
    default:
      return null
  }
}

type CardProps = FieldProps & { known: KnownAnswer | null; onSkip: () => void; retired?: boolean; onRetire?: (retired: boolean) => void }

export function FirstMeetingCard({ question, answer, known, onAnswer, onSkip, retired = false, onRetire }: CardProps) {
  const titleId = useId()
  const [writing, setWriting] = useState(false)
  const { ask, kind, options, notePlaceholder } = question
  const chips = kind === 'budget' ? budgetChoices : []
  const showsNote = kind === 'text' || (notePlaceholder !== undefined && (writing || answer.note !== '' || alwaysWrites.includes(question.key)))
  return (
    <li id={questionId(question.key)} className="card ask-card" aria-labelledby={titleId}>
      <div className="ask-card__head">
        <h3 id={titleId}>{ask}</h3>
        <button type="button" className="button button--quiet button--small" aria-label={`不用問：${ask}`} onClick={onSkip}>
          不用問
        </button>
      </div>
      {known && !hasAnswer(answer) && (
        <p className="hint">
          {known.source}：{known.text}
        </p>
      )}
      {(options.length > 0 || chips.length > 0 || notePlaceholder) && (
        <div className="chip-row" role="group" aria-labelledby={titleId}>
          {chips.map((choice) => (
            <button key={choice} type="button" className={`chip-link${answer.value === choice ? ' chip-link--active' : ''}`} aria-pressed={answer.value === choice} onClick={() => onAnswer({ ...answer, picked: [], value: answer.value === choice ? '' : choice })}>
              {choice}
            </button>
          ))}
          {options.map(({ key, label }) => {
            const active = answer.picked.includes(key)
            return (
              <button key={key} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={() => onAnswer(toggledPick(question, answer, key))}>
                {label}
              </button>
            )
          })}
          {notePlaceholder && !showsNote && (
            <button type="button" className="chip-link ask-card__write" aria-label={`補充：${ask}`} onClick={() => setWriting(true)}>
              ＋ 補充
            </button>
          )}
        </div>
      )}
      <ValueField question={question} answer={answer} onAnswer={onAnswer} />
      {showsNote && (
        <input
          className="input"
          autoFocus={writing}
          aria-label={kind === 'text' ? ask : `${ask}補充`}
          placeholder={notePlaceholder}
          maxLength={maxMeetingNote}
          value={answer.note}
          onChange={(event) => onAnswer({ ...answer, note: event.target.value })}
        />
      )}
      {onRetire && (
        <div className="ask-card__later">
          {retired && <span className="hint">以後的案件不問這題了</span>}
          <button type="button" className="button button--quiet button--small" aria-label={`${retired ? '恢復' : '以後不問'}：${ask}`} onClick={() => onRetire(!retired)}>
            {retired ? '恢復' : '以後不問'}
          </button>
        </div>
      )}
    </li>
  )
}

type RowProps = { question: MeetingQuestion; answer: FirstMeetingAnswer | undefined; known: KnownAnswer | null; onOpen: () => void }

export function FirstMeetingRow({ question, answer, known, onOpen }: RowProps) {
  const skipped = answer?.skipped === true
  const text = hasAnswer(answer) ? answerText(question, answer) : skipped ? '不用問' : (known?.text ?? '')
  const source = skipped || hasAnswer(answer) ? '' : known?.source
  const action = skipped ? '要問' : '改'
  return (
    <li>
      <button type="button" className="ask-row" onClick={onOpen}>
        <span className="ask-row__main">
          <span className="muted">
            {question.ask}
            {source && `（${source}）`}
          </span>
          <span className={skipped ? 'muted' : 'ask-row__answer'}>{text}</span>
        </span>
        <span className="ask-row__action">{action}</span>
      </button>
    </li>
  )
}
