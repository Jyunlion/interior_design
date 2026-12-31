import { useState } from 'react'
import { Link } from 'react-router'
import { awayApi } from '../api/away.ts'
import { api } from '../api/client.ts'
import { errorMessage } from '../api/request.ts'
import type { AwayPeriod, AwayPeriodInput, AwayPlan } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import DeleteConfirm from '../components/DeleteConfirm.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SeenBy from '../components/SeenBy.tsx'
import { awayClients, awayCrews, awayFollowUpLine, awayOtherClients, awayVendors, maxAwayDays, sortedPeriods, visitedBy, type AwayLine, type AwayPerson } from '../lib/awayPlan.ts'
import { formatDay, formatDayRange, taipeiDay } from '../lib/dateText.ts'
import { dayRangeProblem } from '../lib/dayRange.ts'
import { todayInTaipei } from '../lib/format.ts'
import { noticeStatus } from '../lib/stopNoticeStatus.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/days-away.css'

type Editing = { id: number | null; input: AwayPeriodInput }

function Lines({ lines }: { lines: AwayLine[] }) {
  return (
    <ul className="away-lines">
      {lines.map(({ key, text, to }) => (
        <li key={key}>
          <Link to={to}>{text}</Link>
        </li>
      ))}
    </ul>
  )
}

function People({ title, people, sentAt, onTold }: { title: string; people: AwayPerson[]; sentAt: Record<string, string>; onTold: (person: string) => void }) {
  if (people.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label={title}>
      <h3 className="away-part">{title}</h3>
      <ul className="group">
        {people.map(({ person, name, lines, message }) => (
          <li key={person} className="group__item away-person">
            <div className="away-person__main">
              <span className="group__title">{name}</span>
              {lines.length > 0 && <Lines lines={lines} />}
              {sentAt[person] && <span className="reminder-done">✓ {formatDay(taipeiDay(sentAt[person]))}已告訴</span>}
            </div>
            {message && (
              <LineShareLink message={message} className={`button button--small ${sentAt[person] ? 'button--secondary' : 'button--line'}`} label={`${sentAt[person] ? '再傳' : '用'} LINE 告訴${name}`} onShared={() => onTold(person)}>
                {sentAt[person] ? '再傳' : '告訴'}
              </LineShareLink>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Plan({ plan, onSent }: { plan: AwayPlan; onSent: (told: (plan: AwayPlan) => AwayPlan) => void }) {
  const [error, setError] = useState('')
  const clients = awayClients(plan)
  const crews = awayCrews(plan)
  const vendors = awayVendors(plan)
  const sentAt = Object.fromEntries(plan.sent.map((sent) => [sent.person, sent.sentAt]))
  const toTell = [...clients, ...crews, ...vendors].filter(({ message }) => message)
  const left = toTell.filter(({ person }) => !sentAt[person]).length

  async function told(person: string) {
    try {
      const sent = await awayApi.recordSent(plan.id, person)
      onSent((latest) => ({ ...latest, appointments: latest.appointments.map((visit) => (visitedBy(visit) === person ? { ...visit, moving: true } : visit)), sent: [...latest.sent.filter((other) => other.person !== person), sent] }))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const others = awayOtherClients(plan)
  const optional = others.length > 0 && (
    <details>
      <summary>施工中、那幾天沒有約的業主（{others.length}）</summary>
      <div className="stack">
        <p className="hint">不一定要告訴，想先說一聲再傳。</p>
        <People title="想說一聲的業主" people={others} sentAt={sentAt} onTold={told} />
      </div>
    </details>
  )

  if (toTell.length + vendors.length + plan.followUps.length === 0) {
    return (
      <>
        <p className="muted">這幾天沒有排工班、沒有約人，也沒有要請的款、到貨或待辦。</p>
        <ErrorText message={error} />
        {optional}
      </>
    )
  }
  return (
    <div className="stack">
      {toTell.length > 0 && <p className={left > 0 ? 'text-warning' : 'reminder-done'}>{left > 0 ? `還有 ${left} 位沒告訴` : '都告訴過了'}</p>}
      <ErrorText message={error} />
      <People title="業主：約好的、該請款的" people={clients} sentAt={sentAt} onTold={told} />
      <People title="進場的師傅" people={crews} sentAt={sentAt} onTold={told} />
      <People title="會到的貨" people={vendors} sentAt={sentAt} onTold={told} />
      {optional}
      {plan.followUps.length > 0 && (
        <section className="stack" aria-label="到期的事">
          <h3 className="away-part">到期的事</h3>
          <div className="group">
            <div className="group__item">
              <Lines lines={plan.followUps.map(awayFollowUpLine)} />
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

function LoadedPlan({ period }: { period: AwayPeriod }) {
  const plan = useLoaded(`${period.id} ${period.startsOn} ${period.endsOn}`, () => awayApi.plan(period.id))
  if (plan.value) {
    return <Plan plan={plan.value} onSent={plan.change} />
  }
  return plan.phase === 'failed' ? (
    <>
      <ErrorText message={plan.error} />
      <button type="button" className="button button--secondary button--small" onClick={plan.reload}>
        再試一次
      </button>
    </>
  ) : (
    <p className="muted">載入中…</p>
  )
}

function PeriodCard({ period, today, opened, onEdit, onDeleted }: { period: AwayPeriod; today: string; opened: boolean; onEdit: () => void; onDeleted: () => void }) {
  const [open, setOpen] = useState(opened)
  const [deleting, setDeleting] = useState(false)
  const range = formatDayRange(period.startsOn, period.endsOn)
  const status = noticeStatus(period, today, '不在中')
  const over = period.endsOn < today
  return (
    <article className="card stack" aria-label={range}>
      <p className="stop-notice__title">
        <strong>{range}</strong>
        {!over && <span className={`badge badge--${status.badge}`}>{status.text}</span>}
      </p>
      {period.note && <p className="away-note">給自己：{period.note}</p>}
      <div className="button-row">
        {!over && (
          <button type="button" className="button button--secondary button--small" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '收起那幾天的事' : '那幾天的事'}
          </button>
        )}
        <button type="button" className="button button--quiet button--small" aria-label={`修改 ${range}`} onClick={onEdit}>
          修改
        </button>
        <button type="button" className="button button--quiet button--small" aria-label={`刪除 ${range}`} onClick={() => setDeleting(true)}>
          刪除
        </button>
      </div>
      {deleting && (
        <DeleteConfirm
          label={range}
          consequence="已經傳出去的 LINE 不會收回。"
          onDelete={async () => {
            await awayApi.remove(period.id)
            onDeleted()
          }}
          onCancel={() => setDeleting(false)}
        />
      )}
      {open && !over && <LoadedPlan period={period} />}
    </article>
  )
}

function PeriodForm({ editing, onCancel, onSaved }: { editing: Editing; onCancel: () => void; onSaved: (period: AwayPeriod) => void }) {
  const [input, setInput] = useState(editing.input)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fields = useFieldError<'startsOn' | 'endsOn'>()

  function setStart(startsOn: string) {
    setInput({ ...input, startsOn, endsOn: input.endsOn < startsOn || input.endsOn === input.startsOn ? startsOn : input.endsOn })
    fields.clear('startsOn')
    fields.clear('endsOn')
  }

  async function store(): Promise<boolean> {
    const problem = dayRangeProblem(input, maxAwayDays, { start: '請選開始不在的日期', end: '請選最後一天', tooLong: `一次最多 ${maxAwayDays} 天` })
    if (problem) {
      fields.fail(problem.field, problem.error)
      return false
    }
    setBusy(true)
    try {
      onSaved(editing.id === null ? await awayApi.create(input) : await awayApi.update(editing.id, input))
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: input, what: '不在的日子', save: store })
  const datesChanged = editing.id !== null && (input.startsOn !== editing.input.startsOn || input.endsOn !== editing.input.endsOn)

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={editing.id === null ? '新增不在的日子' : '修改不在的日子'}>
      <div className="grid-2">
        <label className="field">
          <span>從哪天</span>
          <input className="input" type="date" value={input.startsOn} onChange={(e) => setStart(e.target.value)} {...fields.control('startsOn')} />
          <ErrorText id={fields.errorId('startsOn')} message={fields.message('startsOn')} />
        </label>
        <label className="field">
          <span>到哪天（含）</span>
          <input
            className="input"
            type="date"
            value={input.endsOn}
            min={input.startsOn || undefined}
            onChange={(e) => {
              setInput({ ...input, endsOn: e.target.value })
              fields.clear('endsOn')
            }}
            {...fields.control('endsOn')}
          />
          <ErrorText id={fields.errorId('endsOn')} message={fields.message('endsOn')} />
        </label>
      </div>
      <label className="field">
        <span>
          給自己的備註（選填）
          <SeenBy who="me" />
        </span>
        <input className="input" maxLength={200} placeholder="例：回老家" value={input.note} onChange={(e) => setInput({ ...input, note: e.target.value })} />
      </label>
      <p className="hint">工地照排程做，不會改到任何日期。</p>
      {datesChanged && <p className="hint">日期改了，要重新告訴大家，之前的「已告訴」會清掉。</p>}
      <ErrorText message={error} reveal />
      <ActionBar>
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </ActionBar>
    </form>
  )
}

const sampleDays: SketchRow[] = [
  { name: '林小姐', detail: '那幾天要確認磁磚', end: '已告訴' },
  { name: '阿明師傅', detail: '水電，那幾天在工地', end: '已告訴' },
  { name: '建材行', detail: '那幾天送料', end: '還沒告訴' },
]

function DaysAwayPage() {
  const periods = useLoaded('away', api.listAwayPeriods)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [status, setStatus] = useState('')
  const today = todayInTaipei()
  const listed = periods.value ?? []
  const { ahead, past } = sortedPeriods(listed, today)

  const empty = periods.phase === 'ready' && ahead.length === 0
  const add = (
    <button
      type="button"
      className="button button--primary"
      disabled={periods.phase !== 'ready'}
      onClick={() => {
        setEditing({ id: null, input: { startsOn: '', endsOn: '', note: '' } })
        setStatus('')
      }}
    >
      新增不在的日子
    </button>
  )

  function card(period: AwayPeriod) {
    return (
      <PeriodCard
        key={period.id}
        period={period}
        today={today}
        opened={period === ahead[0]}
        onEdit={() => {
          setEditing({ id: period.id, input: { startsOn: period.startsOn, endsOn: period.endsOn, note: period.note } })
          setStatus('')
        }}
        onDeleted={() => {
          periods.change((latest) => latest.filter(({ id }) => id !== period.id))
          setStatus('已刪除')
        }}
      />
    )
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="我不在的日子" backTo="/studio" />
      {editing ? (
        <PeriodForm
          editing={editing}
          onCancel={() => setEditing(null)}
          onSaved={(period) => {
            periods.change((latest) => [period, ...latest.filter(({ id }) => id !== period.id)])
            setEditing(null)
            setStatus('已儲存')
          }}
        />
      ) : (
        <div className="stack">
          {periods.phase === 'loading' && <p className="muted">載入中…</p>}
          {periods.phase === 'failed' && (
            <>
              <ErrorText message={periods.error} />
              <button type="button" className="button button--secondary" onClick={periods.reload}>
                再試一次
              </button>
            </>
          )}
          {empty && status && (
            <p className="muted" role="status">
              {status}
            </p>
          )}
          {empty && <EmptySketch title="接下來沒有不在的日子" rows={sampleDays} action={add} />}
          {ahead.map(card)}
          {past.length > 0 && (
            <details>
              <summary>過去的（{past.length}）</summary>
              <div className="stack">{past.map(card)}</div>
            </details>
          )}
          {!empty && <ActionBar status={status}>{add}</ActionBar>}
        </div>
      )}
    </main>
  )
}

export default DaysAwayPage
