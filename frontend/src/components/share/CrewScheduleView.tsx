import { useState } from 'react'
import { crewScheduleCalendarUrl } from '../../api/client.ts'
import type { CrewScheduleShare, CrewScheduleVisit } from '../../api/types.ts'
import { webcalUrl } from '../../lib/calendarFeed.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import { formatDayRange } from '../../lib/schedule.ts'
import { copyText } from '../../lib/share.ts'
import LineBrowserHint from './LineBrowserHint.tsx'

type Props = { token: string; schedule: CrewScheduleShare['schedule'] }

function visitStatus(visit: CrewScheduleVisit): { text: string; badge: string } {
  if (visit.rescheduling) {
    return { text: '改期申請中', badge: 'warning' }
  }
  return visit.confirmed ? { text: '已確認進場', badge: 'confirmed' } : { text: '還沒確認', badge: 'warning' }
}

function mapUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

function VisitCard({ visit, today }: { visit: CrewScheduleVisit; today: string }) {
  const status = visitStatus(visit)
  return (
    <li className="crew-hero" aria-label={`${visit.caseName} ${visit.trade}`}>
      <p className="crew-hero__trade">
        {visit.trade}・{visit.caseName}
        {visit.startsOn <= today && <span className="badge badge--sent">進行中</span>}
        <span className={`badge badge--${status.badge}`}>{status.text}</span>
      </p>
      <p className="crew-hero__dates">{formatDayRange(visit.startsOn, visit.endsOn)}</p>
      {visit.address && (
        <p className="crew-schedule__address">
          {visit.address}{' '}
          <a className="button button--secondary button--small no-print" href={mapUrl(visit.address)} target="_blank" rel="noreferrer">
            導航
          </a>
        </p>
      )}
      {visit.crewToken ? (
        <a className="button button--primary button--block button--large" href={`/s/${encodeURIComponent(visit.crewToken)}`}>
          打開進場連結
        </a>
      ) : (
        <p className="hint">設計師還沒傳進場連結，日期確定後會再傳給您。</p>
      )}
    </li>
  )
}

function CalendarSubscribe({ token }: { token: string }) {
  const [notice, setNotice] = useState('')
  const url = `${window.location.origin}${crewScheduleCalendarUrl(token)}`

  async function handleCopy() {
    setNotice((await copyText(url)) ? '已複製網址' : '無法自動複製，請長按網址自行複製')
  }

  return (
    <section className="stack no-print" aria-label="訂閱行事曆">
      <a className="button button--secondary button--block" href={webcalUrl(url)}>
        加到手機行事曆（自動更新）
      </a>
      <LineBrowserHint />
      <details>
        <summary>用 Google 日曆或其他行事曆</summary>
        <div className="stack">
          <p className="hint">複製下面的網址，在 Google 日曆電腦版「其他日曆 ＋ → 以網址新增」貼上。這個網址只給您用，請不要轉傳。</p>
          <input className="input calendar-feed__url" readOnly aria-label="行事曆訂閱網址" value={url} onFocus={(event) => event.currentTarget.select()} />
          <button type="button" className="button button--secondary button--small" onClick={handleCopy}>
            複製網址
          </button>
          {notice && <p className="notice">{notice}</p>}
        </div>
      </details>
    </section>
  )
}

function CrewScheduleView({ token, schedule }: Props) {
  const today = todayInTaipei()
  return (
    <section className="stack">
      <p className="muted">{crewGreeting(schedule.crewName, '師傅您好')}，以下是您接下來在各案的進場，排程有變會自動更新。要確認或回報，請點每一筆的「打開進場連結」。</p>
      <CalendarSubscribe token={token} />
      {schedule.visits.length === 0 ? (
        <p className="empty">目前沒有排定的進場，有新的會出現在這裡。</p>
      ) : (
        <ul className="stack crew-schedule" aria-label="接下來的進場">
          {schedule.visits.map((visit, index) => (
            <VisitCard key={`${index}-${visit.startsOn}-${visit.caseName}-${visit.trade}`} visit={visit} today={today} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default CrewScheduleView
