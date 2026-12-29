import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import type { Workload, WorkloadRow } from '../api/types.ts'
import { workloadApi } from '../api/workload.ts'
import AppNav from '../components/AppNav.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import LoadTrack from '../components/schedule/LoadTrack.tsx'
import { halfYearPath, inOrder, leadPath, loadRows, loadStory, monthsFrom, runningMonths, wishedMonth, type LoadRow, type Month, type Wishes } from '../lib/halfYear.ts'
import { rowKey, tryNextCasePath } from '../lib/nextCase.ts'
import { revealPanel } from '../lib/reveal.ts'
import { keptNextCase } from '../lib/useCashTrial.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/half-year.css'

let keptWishes: Wishes = {}

type RowProps = { row: LoadRow; months: Month[]; today: string; asked: boolean; wish?: string; onWish: (month: string) => void }

function HalfYearRow({ row, months, today, asked, wish, onWish }: RowProps) {
  const element = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (asked) {
      revealPanel(element.current)
    }
  }, [asked])

  return (
    <li ref={element} className={`half-year__row half-year__row--${row.kind}${asked ? ' half-year__row--asked' : ''}`}>
      <div className="half-year__who">
        <Link className="half-year__name" to={row.to}>
          {row.name}
        </Link>
        {row.note && <span className="muted">{row.note}</span>}
        {row.undated && (
          <Link className="half-year__fill" to={`${row.to.split('?')[0]}/edit?return=${encodeURIComponent(halfYearPath())}#case-dates`}>
            填開工日 ›
          </Link>
        )}
        {row.kind === 'lead' && (
          <span className="half-year__ask">
            <label>
              <span>想幾月開工</span>
              <select className="input" value={wish} onChange={(event) => onWish(event.target.value)}>
                <option value="">還不知道</option>
                {wish && !months.some(({ start }) => start.startsWith(wish)) && <option value={wish}>{wish.replace('-', '/')}</option>}
                {months.map(({ start, label }) => (
                  <option key={start} value={start.slice(0, 7)}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Link to={tryNextCasePath(row.key)}>現金撐得住嗎 ›</Link>
          </span>
        )}
      </div>
      {(row.design || row.build) && <LoadTrack row={row} months={months} today={today} />}
    </li>
  )
}

function HalfYear({ workload: { rows, habits, today }, askedKey }: { workload: Workload; askedKey: string | null }) {
  const [wishes, setWishes] = useState(keptWishes)
  const months = monthsFrom(today)
  const placed = inOrder(loadRows(rows, { weeks: habits.weeks, today, wishes, trial: keptNextCase() }))
  const running = runningMonths(placed, months, today)
  const story = loadStory(placed, months, today)
  const leadOf = (key: string): WorkloadRow | undefined => rows.find((row) => rowKey(row) === key)

  function wish(key: string, month: string) {
    keptWishes = { ...wishes, [key]: month }
    setWishes(keptWishes)
  }

  if (placed.length === 0) {
    return <p className="empty">還沒有進行中的案子，也沒有洽談中的客人。</p>
  }
  return (
    <>
      <div className="half-year__story" role="status">
        <p>
          <strong>{story.headline}</strong> {story.quiet && <strong>{story.quiet}</strong>}
        </p>
        {story.others && <p className="muted">{story.others}</p>}
      </div>
      <section className="half-year" aria-label="接下來半年的案子">
        <div className="half-year__head">
          <span className="half-year__legend">
            <span className="half-year__key half-year__key--design">設計</span>
            <span className="half-year__key half-year__key--build">施工</span>
            <span className="half-year__key half-year__key--guess">還沒定</span>
          </span>
          <ol className="half-year__months" aria-label="每個月同時幾案">
            {running.map(({ start, label, design, build, withLeads }) => (
              <li key={start}>
                <span>{label}</span>
                <strong>
                  {design + build}
                  <span className="visually-hidden"> 案</span>
                </strong>
                <span className="muted">{withLeads > design + build ? `最多 ${withLeads}` : ''}</span>
              </li>
            ))}
          </ol>
        </div>
        <ul className="half-year__rows">
          {placed.map((row) => {
            const lead = row.kind === 'lead' ? leadOf(row.key) : undefined
            return <HalfYearRow key={row.key} row={row} months={months} today={today} asked={row.key === askedKey} wish={lead && wishedMonth(lead, wishes, habits.weeks, today)} onWish={(month) => wish(row.key, month)} />
          })}
        </ul>
      </section>
      <p className="hint">{habits.weekCases > 0 ? `沒填日期的，照你做完的 ${habits.weekCases} 案先抓 ${habits.weeks} 週。` : `沒填日期的，先抓 ${habits.weeks} 週。`}這裡選的月份不會存進案件。</p>
    </>
  )
}

function HalfYearPage() {
  const [searchParams] = useSearchParams()
  const askedKey = searchParams.get('lead')
  const { back = '/schedule' } = (useLocation().state as { back?: string } | null) ?? {}
  const workload = useLoaded('workload', workloadApi.load)
  return (
    <main className="page page--with-bar page--wide">
      <PageHeader title="接下來半年" backTo={askedKey ? leadPath(askedKey) : back} />
      {workload.value ? (
        <HalfYear workload={workload.value} askedKey={askedKey} />
      ) : workload.phase === 'failed' ? (
        <LoadRetryNotice text={`接下來半年的案子沒載入。${workload.error}`} onRetry={workload.reload} />
      ) : (
        <p className="muted">載入中…</p>
      )}
      <AppNav />
    </main>
  )
}

export default HalfYearPage
