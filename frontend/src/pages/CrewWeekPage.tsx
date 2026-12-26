import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { crewWeekApi } from '../api/crewWeek.ts'
import type { CrewWeek, CrewWeekPerson } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PersonWeek from '../components/schedule/PersonWeek.tsx'
import SentPerson from '../components/schedule/SentPerson.tsx'
import { comingMonday, needsSending, thisMonday } from '../lib/crewWeek.ts'
import { shortRange } from '../lib/crewDateChange.ts'
import { afterSending } from '../lib/crewWeekSend.ts'
import { todayInTaipei } from '../lib/format.ts'
import { revealPanel } from '../lib/reveal.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/crew-week.css'
import { errorMessage } from '../api/request.ts'
import { addDays } from '../lib/dateText.ts'

async function weekWithLinks(from: string): Promise<CrewWeek> {
  const week = await crewWeekApi.week(from)
  const linked = week.people.every(({ contactId, scheduleToken, visits }) => (!contactId || scheduleToken) && visits.every(({ shareToken }) => shareToken))
  return linked ? week : crewWeekApi.links(from)
}

function CrewWeekPage() {
  const today = todayInTaipei()
  const [searchParams, setSearchParams] = useSearchParams()
  const thisWeek = searchParams.get('week') === 'this'
  const from = thisWeek ? thisMonday(today) : comingMonday(today)
  const name = thisWeek ? '這週' : '下週'

  return (
    <main className="page page--with-bar">
      <PageHeader title={`傳${name}行程`} backTo="/schedule" />
      <div className="segmented segmented--4" role="group" aria-label="哪一週">
        {[
          { label: '下週', monday: comingMonday(today), chosen: !thisWeek, search: '' },
          { label: '這週', monday: thisMonday(today), chosen: thisWeek, search: 'week=this' },
        ].map(({ label, monday, chosen, search }) => (
          <button key={label} type="button" className={`segmented__option${chosen ? ' segmented__option--active' : ''}`} aria-pressed={chosen} onClick={() => setSearchParams(search, { replace: true })}>
            {label} {shortRange({ startsOn: monday, endsOn: addDays(monday, 6) })}
          </button>
        ))}
      </div>
      <WeekPeople key={from} from={from} name={name} today={today} />
      <AppNav />
    </main>
  )
}

function withMark(person: CrewWeekPerson, sentAt = ''): CrewWeekPerson {
  const recorded = person.sentAt !== null && Date.parse(person.sentAt) >= Date.parse(sentAt)
  return sentAt === '' || recorded ? person : afterSending(person, sentAt)
}

function WeekPeople({ from, name, today }: { from: string; name: string; today: string }) {
  const week = useLoaded(`crew-week:${from}`, () => weekWithLinks(from))
  const { value, reload } = week
  const [marks, setMarks] = useState<Record<string, string>>({})
  const [justSent, setJustSent] = useState<ReadonlySet<string>>(new Set())
  const [recording, setRecording] = useState(0)
  const [error, setError] = useState('')
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const comeBack = () => document.visibilityState === 'visible' && recording === 0 && reload()
    document.addEventListener('visibilitychange', comeBack)
    return () => document.removeEventListener('visibilitychange', comeBack)
  }, [recording, reload])

  const people = (value?.people ?? []).map((person) => withMark(person, marks[person.key]))
  const listed = people.filter((person) => needsSending(person) || person.state === 'reschedule' || justSent.has(person.key))
  const waiting = people.filter((person) => person.state === 'sent' && !listed.includes(person))
  const settled = people.filter((person) => !listed.includes(person) && !waiting.includes(person))
  const left = people.filter(needsSending)
  const next = left[0]?.key

  useEffect(() => {
    if (justSent.size > 0 && next) {
      revealPanel(list.current?.querySelector<HTMLElement>('.week-person--next'))
    }
  }, [justSent, next])

  if (!value) {
    return week.phase === 'failed' ? <LoadRetryNotice text={`${name}的行程沒載入。${week.error}`} onRetry={reload} /> : <p className="muted">載入中…</p>
  }

  const showing = value
  const mark = (key: string, sentAt: string) => setMarks((current) => ({ ...current, [key]: sentAt }))

  function unmark(key: string) {
    mark(key, '')
    setJustSent((keys) => new Set([...keys].filter((sent) => sent !== key)))
  }

  async function record(action: () => Promise<void>) {
    setRecording((count) => count + 1)
    setError('')
    await action()
    setRecording((count) => count - 1)
    reload()
  }

  const send = (person: CrewWeekPerson) =>
    record(async () => {
      if (needsSending(person)) {
        setJustSent((keys) => new Set([...keys, person.key]))
      }
      mark(person.key, new Date().toISOString())
      try {
        mark(person.key, (await crewWeekApi.told(person.visits)).sentAt)
      } catch {
        unmark(person.key)
        setError(`「已傳」沒記到，${person.name}還列在沒傳的名單。`)
      }
    })

  const takeBack = (person: CrewWeekPerson) =>
    record(async () => {
      try {
        await crewWeekApi.untold({ visitIds: person.visits.map(({ id }) => id), sentAt: person.sentAt ?? '' })
        unmark(person.key)
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  const sentRow = (person: CrewWeekPerson) => <SentPerson key={person.key} person={person} week={showing} today={today} busy={recording > 0} onSent={() => void send(person)} onTakeBack={() => void takeBack(person)} />

  return (
    <>
      <ErrorText message={error} />
      {people.length === 0 && <p className="empty">{name}沒有師傅要進場。</p>}
      {people.length > 0 && (
        <h2 className="week-count" role="status">
          {left.length > 0 ? `還有 ${left.length} 位沒傳` : listed.some(({ state }) => state === 'reschedule') ? '剩下想改期的要先回覆' : '都傳了'}
        </h2>
      )}
      {listed.length > 0 && (
        <ul ref={list} className="group" aria-label="要傳的師傅">
          {listed.map((person) =>
            needsSending(person) || person.state === 'reschedule' ? (
              <PersonWeek key={person.key} person={person} week={showing} today={today} next={person.key === next} onSent={() => void send(person)} />
            ) : (
              sentRow(person)
            ),
          )}
        </ul>
      )}
      {waiting.length > 0 && (
        <section className="stack" aria-label="等師傅確認">
          <h2 className="section-title">
            等師傅確認 <span className="muted">{waiting.length} 位</span>
          </h2>
          <ul className="group">{waiting.map(sentRow)}</ul>
        </section>
      )}
      {settled.length > 0 && (
        <section className="stack" aria-label="不用再傳">
          <h2 className="section-title">
            不用再傳 <span className="muted">{settled.length} 位</span>
          </h2>
          <ul className="group">{settled.map(sentRow)}</ul>
        </section>
      )}
    </>
  )
}

export default CrewWeekPage
