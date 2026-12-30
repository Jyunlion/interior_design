import { type ReactNode, useRef, useState } from 'react'
import { answerVisitAsk } from '../../api/visitAsk.ts'
import type { ShareView, VisitAnswer, VisitAskSheet, VisitAskState } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { quickDays } from '../../lib/quickDays.ts'
import { askedLanes, askedTapeFrom, clashDays, spokenDays } from '../../lib/visitTape.ts'
import ErrorText from '../ErrorText.tsx'
import DayRangeText from './DayRangeText.tsx'
import VisitTape from './VisitTape.tsx'
import QuickDays from './QuickDays.tsx'
import '../../styles/crew-ask-share.css'
import { errorMessage } from '../../api/request.ts'

type Props = { token: string; sheet: VisitAskSheet; onUpdated: (view: ShareView) => void }

const closedText: Record<Exclude<VisitAskState, 'open'>, string> = {
  chosen: '就麻煩您了！進場通知會另外傳給您，工地地址在那裡面。',
  filled: '這次已經找到人了，謝謝您！',
  changed: '日期有改，這一則不用回了。需要的話設計師會再問您。',
  off: '這次先不進場了，不用回覆，謝謝您！',
  over: '這次的日期已經過了，不用回覆，謝謝您！',
}

const choices: { value: VisitAnswer; label: string }[] = [
  { value: 'yes', label: '可以' },
  { value: 'no', label: '不行' },
  { value: 'other_dates', label: '可以，但要改到…' },
]

function answeredText({ answer, answerStartsOn, answerEndsOn }: VisitAskSheet): ReactNode {
  switch (answer) {
    case 'yes':
      return '可以'
    case 'no':
      return '不行'
    default:
      return (
        <>
          可以，但要改到 <DayRangeText startsOn={answerStartsOn} endsOn={answerEndsOn} />
        </>
      )
  }
}

function CrewAskView({ token, sheet, onUpdated }: Props) {
  const [picksDate, setPicksDate] = useState(false)
  const [startsOn, setStartsOn] = useState(sheet.answerStartsOn)
  const [note, setNote] = useState(sheet.note)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const status = useRef<HTMLDivElement>(null)
  const open = sheet.state === 'open'
  const today = todayInTaipei()
  const tapeFrom = askedTapeFrom(sheet.startsOn, today)
  const clashes = clashDays(sheet, sheet.bookedDays ?? [])

  async function send(answer: VisitAnswer) {
    if (answer === 'other_dates' && !startsOn) {
      setError('請先選可以進場的日期')
      return
    }
    setBusy(true)
    try {
      onUpdated(await answerVisitAsk(token, { answer, startsOn: answer === 'other_dates' ? startsOn : '', note }))
      setError('')
      setPicksDate(false)
      requestAnimationFrame(() => revealMessage(status.current))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function pick(answer: VisitAnswer) {
    setError('')
    if (answer === 'other_dates') {
      setPicksDate(true)
      return
    }
    void send(answer)
  }

  const shownChoice = picksDate ? 'other_dates' : sheet.answer
  return (
    <div className="stack crew-ask">
      <section className="card stack">
        <p>
          {crewGreeting(sheet.crewName)}，想請問<strong>{sheet.trade}</strong>這次您能不能來？
        </p>
        <p className="crew-ask__days"><DayRangeText startsOn={sheet.startsOn} endsOn={sheet.endsOn} /></p>
        {sheet.location && <p>{sheet.location}</p>}
        {clashes.length > 0 && <p className="crew-ask__clash">{spokenDays(clashes)}您已經排了別的案子</p>}
      </section>
      {open && <VisitTape label="這次和您已經排的日子" from={tapeFrom} today={today} lanes={askedLanes(sheet, sheet.bookedDays ?? [], tapeFrom)} />}
      <div ref={status} role="status">
        {sheet.state !== 'open' ? (
          <p className={`notice${sheet.state === 'chosen' ? ' notice--done' : ''}`}>{closedText[sheet.state]}</p>
        ) : (
          sheet.answer && <p className="notice notice--done">已回覆設計師「{answeredText(sheet)}」，謝謝您！要改就再按一次。</p>
        )}
      </div>
      {open && (
        <>
          <div className="crew-ask__choices" role="group" aria-label="能不能來">
            {choices.map(({ value, label }) => (
              <button key={value} type="button" className={`button button--block ${shownChoice === value || (!shownChoice && value === 'yes') ? 'button--primary' : 'button--secondary'}`} aria-pressed={shownChoice === value} disabled={busy} onClick={() => pick(value)}>
                {label}
              </button>
            ))}
          </div>
          {picksDate && (
            <>
              <QuickDays days={quickDays(sheet.laterDays ?? [], today)} plannedOn={sheet.startsOn} today={today} picked={startsOn} onPick={setStartsOn} />
              <label className="field">
                <span>哪天可以開始</span>
                <input className="input" type="date" min={today} value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
              </label>
            </>
          )}
          <label className="field">
            <span>想補充的話（選填）</span>
            <textarea className="input" rows={2} maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <ErrorText message={error} />
          {picksDate ? (
            <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void send('other_dates')}>
              送出
            </button>
          ) : (
            sheet.answer &&
            note.trim() !== sheet.note && (
              <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => sheet.answer && void send(sheet.answer)}>
                送出補充
              </button>
            )
          )}
        </>
      )}
    </div>
  )
}

export default CrewAskView
