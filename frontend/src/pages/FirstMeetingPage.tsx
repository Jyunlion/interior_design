import { useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import type { FirstMeeting, FirstMeetingFields } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import { FirstMeetingCard, FirstMeetingRow } from '../components/FirstMeetingCard.tsx'
import FirstMeetingReview from '../components/FirstMeetingReview.tsx'
import PageHeader from '../components/PageHeader.tsx'
import QuestionTape from '../components/QuestionTape.tsx'
import StylePhotosLink from '../components/StylePhotosLink.tsx'
import { agendaPath } from '../lib/agendaPath.ts'
import { autosaveStatusText } from '../lib/autosave.ts'
import { blankAnswer, hasAnswer, isSettled, knownAnswer, maxMeetingQuestion, type MeetingQuestion, meetingQuestions, startingAnswer } from '../lib/firstMeeting.ts'
import { type MeetingFill, type MeetingOutcome, meetingOutcome, noChoices, pickedFillsOf, pickedNeedsOf } from '../lib/firstMeetingNeeds.ts'
import { todayInTaipei } from '../lib/format.ts'
import { loadDeclinedNeeds, saveDeclinedNeeds } from '../lib/declinedNeeds.ts'
import { needSuggestions } from '../lib/needSuggestions.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { useFirstMeeting } from '../lib/useFirstMeeting.ts'
import StylePhotosPage from './StylePhotosPage.tsx'
import '../styles/first-meeting.css'
import '../styles/meeting-agenda.css'
import { needsPath } from '../lib/casePlaces.ts'
import { siteVisitPath } from '../lib/siteVisitPath.ts'
import { storagePath } from '../lib/storagePath.ts'
import SeenBy from '../components/SeenBy.tsx'

const nothingToFill: FirstMeetingFields = { budget: 0, areaPing: 0, startOn: '', finishOn: '' }

function backPath(params: URLSearchParams, caseId: number): string {
  switch (params.get('from')) {
    case 'needs':
      return needsPath(caseId)
    case 'agenda':
      return agendaPath(caseId)
    case 'visit':
      return siteVisitPath(caseId)
    default:
      return `/cases/${caseId}?tab=design`
  }
}

function AddQuestion({ busy, onAdd }: { busy: boolean; onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState('')
  const field = useRef<HTMLInputElement>(null)

  async function add(): Promise<boolean> {
    if (!text.trim()) {
      field.current?.focus()
      return false
    }
    const added = await onAdd(text)
    if (added) {
      setText('')
    }
    return added
  }

  const { form, submit } = useKeepTyping({ value: text.trim(), what: text.trim(), save: add })

  return (
    <form ref={form} className="agenda-add" onSubmit={submit}>
      <input ref={field} className="input" aria-label="自己加一題，以後都會問" placeholder="自己加一題，以後都會問" maxLength={maxMeetingQuestion} value={text} onChange={(event) => setText(event.target.value)} />
      <button type="submit" className="button button--secondary" disabled={busy}>
        加入
      </button>
    </form>
  )
}

function savedText(before: FirstMeeting, after: FirstMeeting, fills: MeetingFill[]): string {
  const added = after.needs.length - before.needs.length
  const filled = fills.filter(({ field, value }) => after.case[field] === value).map(({ label }) => label)
  return [added > 0 && `加了 ${added} 項需求`, filled.length > 0 && `填好${filled.join('、')}`].filter(Boolean).join('，')
}

function hasWork({ needs, fills, conflicts }: MeetingOutcome): boolean {
  return needs.length + fills.length + conflicts.length > 0
}

function byTopic(questions: MeetingQuestion[]): { topic: string; questions: MeetingQuestion[] }[] {
  const topics = [...new Set(questions.map(({ topic }) => topic))]
  return topics.map((topic) => ({ topic, questions: questions.filter((question) => question.topic === topic) }))
}

function MeetingQuestions() {
  const caseId = Number(useParams().caseId)
  const [params, setParams] = useSearchParams()
  const { meeting, answers, error, busy, saveState, answer, flush, addQuestion, retireQuestion, apply } = useFirstMeeting(caseId)
  const [settledAtFirst, setSettledAtFirst] = useState<string[] | null>(null)
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({})
  const [declined, setDeclined] = useState(() => loadDeclinedNeeds(caseId))
  const [choices, setChoices] = useState(noChoices)
  const [saved, setSaved] = useState('')
  const [dateError, setDateError] = useState('')
  const reviewing = params.get('view') === 'review'

  if (meeting && !settledAtFirst) {
    setSettledAtFirst(meetingQuestions(meeting, answers).filter((question) => isSettled(question, meeting, answers)).map(({ key }) => key))
  }

  if (!meeting || !settledAtFirst) {
    return (
      <main className="page">
        <PageHeader title="第一次見面要問的" backTo={backPath(params, caseId)} />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const questions = meetingQuestions(meeting, answers)
  const outcome = meetingOutcome(meeting, answers, todayInTaipei())
  const worthReviewing = hasWork(outcome) || questions.some(({ key }) => hasAnswer(answers[key]))
  const { picked, left: leftOut } = pickedNeedsOf(outcome.needs, declined, choices)
  const fills = pickedFillsOf(outcome.fills, choices)
  const fold = (key: string, open: boolean) => setUnfolded((current) => ({ ...current, [key]: open }))

  function review() {
    void flush()
    setSaved('')
    setParams((current) => new URLSearchParams([...current, ['view', 'review']]))
    window.scrollTo({ top: 0 })
  }

  async function store(before: FirstMeeting) {
    const fields = { ...nothingToFill, ...Object.fromEntries(fills.map(({ field, value }) => [field, value])) }
    const startOn = before.case.startOn || fields.startOn
    const finishOn = before.case.finishOn || fields.finishOn
    if (startOn && finishOn && finishOn < startOn) {
      setDateError('預計完工不能早於預計開工，改一下日期。')
      return
    }
    setDateError('')
    const after = await apply({ ...fields, needs: picked })
    if (after) {
      const notWanted = [...leftOut, ...(after.intake ? needSuggestions({ needs: after.needs, rooms: after.rooms, intake: after.intake }) : [])].map(({ sourceKey }) => sourceKey)
      const nextDeclined = [...new Set([...declined.filter((key) => !picked.some(({ sourceKey }) => sourceKey === key)), ...notWanted])]
      saveDeclinedNeeds(caseId, nextDeclined)
      setDeclined(nextDeclined)
      setChoices(noChoices)
      setSaved(savedText(before, after, fills))
      window.scrollTo({ top: 0 })
    }
  }

  function questionItem(question: MeetingQuestion, shown: FirstMeeting, settled: string[]) {
    const { key, ownId } = question
    const known = knownAnswer(question, shown)
    if (!(unfolded[key] ?? !settled.includes(key))) {
      return (
        <FirstMeetingRow
          key={key}
          question={question}
          answer={answers[key]}
          known={known}
          onOpen={() => {
            if (answers[key]?.skipped) {
              answer({ ...answers[key], skipped: false })
            }
            fold(key, true)
          }}
        />
      )
    }
    return (
      <FirstMeetingCard
        key={key}
        question={question}
        answer={startingAnswer(question, shown, answers)}
        known={known}
        onAnswer={answer}
        onSkip={() => {
          answer({ ...(answers[key] ?? blankAnswer(key)), skipped: true })
          fold(key, false)
        }}
        retired={shown.ownQuestions.some(({ id, retired }) => id === ownId && retired)}
        onRetire={ownId === undefined ? undefined : (retired) => void retireQuestion(ownId, retired)}
      />
    )
  }

  if (reviewing) {
    return (
      <main className="page page--with-bar">
        <PageHeader title="整理成需求" backTo={`?${new URLSearchParams([...params].filter(([key]) => key !== 'view'))}`} />
        <p className="muted">{meeting.case.name}</p>
        <ErrorText message={error || dateError} />
        {saved && (
          <div className="notice notice--action" role="status">
            <span>✓ {saved}</span>
            <Link className="button button--secondary button--small" to={needsPath(caseId)}>
              看需求清單
            </Link>
          </div>
        )}
        {!(saved && !hasWork(outcome)) && <FirstMeetingReview caseId={caseId} meeting={meeting} outcome={outcome} declined={declined} choices={choices} onChoose={setChoices} />}
        {outcome.needs.length + outcome.fills.length > 0 && (
          <ActionBar>
            <button type="button" className="button button--primary" disabled={busy || picked.length + fills.length === 0} onClick={() => void store(meeting)}>
              {picked.length > 0 ? `加入 ${picked.length} 項需求` : '填進案件資料'}
            </button>
          </ActionBar>
        )}
      </main>
    )
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="第一次見面要問的" backTo={backPath(params, caseId)} />
      <p className="muted">{meeting.case.name}<SeenBy who="me" /></p>
      <QuestionTape questions={questions} settled={(question) => isSettled(question, meeting, answers)} />
      <ErrorText message={error} />
      <StylePhotosLink caseId={caseId} seen={meeting.photos} />
      {byTopic(questions).map(({ topic, questions: asked }) => (
        <section key={topic} className="stack" aria-label={topic}>
          <h2 className="section-title">{topic}</h2>
          <ul className="ask-list">
            {asked.map((question) => questionItem(question, meeting, settledAtFirst))}
          </ul>
        </section>
      ))}
      <Link className="group__link measure-link" to={storagePath(caseId, 'first-meeting')}>
        <span className="group__main">
          <span className="group__title">收納夠不夠</span>
          <span className="muted">衣服、鞋、書有多少，算要留多少櫃子</span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <AddQuestion
        busy={busy}
        onAdd={async (text) => {
          const key = await addQuestion(text)
          if (key) {
            fold(key, true)
          }
          return key !== ''
        }}
      />
      <ActionBar status={saveState.phase === 'failed' ? '還沒傳上去，先存在這台裝置' : saveState.phase === 'idle' ? undefined : autosaveStatusText(saveState)} statusTone={saveState.phase === 'failed' ? 'due' : 'done'}>
        <button type="button" className={`button ${worthReviewing ? 'button--primary' : 'button--secondary'}`} onClick={review}>
          整理成需求
        </button>
      </ActionBar>
    </main>
  )
}

function FirstMeetingPage() {
  return useParams().view === 'photos' ? <StylePhotosPage /> : <MeetingQuestions />
}

export default FirstMeetingPage
