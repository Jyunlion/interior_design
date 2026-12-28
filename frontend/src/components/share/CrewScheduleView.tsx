import { useState } from 'react'
import type { CrewInsuranceInput, CrewScheduleShare, CrewScheduleVisit } from '../../api/types.ts'
import { webcalUrl } from '../../lib/calendarFeed.ts'
import { mapHref } from '../../lib/contactLinks.ts'
import { crewDateChangeText } from '../../lib/crewDateChange.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import DayRangeText from './DayRangeText.tsx'
import { copyText } from '../../lib/share.ts'
import { seenContent, useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { offDaysText } from '../../lib/workCalendar.ts'
import ErrorText from '../ErrorText.tsx'
import { UnreportedVisits, VisitNews, VisitsWithNothingUrgent, VisitsToFinish } from './CrewFinishedVisits.tsx'
import CrewScheduleInsurance from './CrewScheduleInsurance.tsx'
import CrewScheduleLabor from './CrewScheduleLabor.tsx'
import LineBrowserHint from './LineBrowserHint.tsx'
import '../../styles/crew-link.css'
import { crewShareApi } from '../../api/crewShare.ts'
import { crewScheduleCalendarUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { token: string; schedule: CrewScheduleShare['schedule']; onUpdated: (view: CrewScheduleShare) => void }

type VisitCardProps = {
  visit: CrewScheduleVisit
  today: string
  crewName: string
  onConfirm: () => Promise<void>
  onReportLabor: (workers: number) => Promise<void>
  onLeave: (last: boolean, seen: string) => Promise<void>
}

function visitStatus(visit: CrewScheduleVisit): { text: string; badge: string } {
  if (visit.rescheduling) {
    return { text: '改期申請中', badge: 'warning' }
  }
  return visit.confirmed ? { text: '已確認進場', badge: 'confirmed' } : { text: '還沒確認', badge: 'warning' }
}

function canConfirm(visit: CrewScheduleVisit): boolean {
  return !visit.confirmed && !visit.rescheduling && visit.crewToken !== ''
}

function ConfirmVisit({ crewName, onConfirm }: Pick<VisitCardProps, 'crewName' | 'onConfirm'>) {
  const reloadWhenChanged = useReloadWhenChanged()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleConfirm() {
    setBusy(true)
    try {
      await onConfirm()
      setError('')
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack no-print">
      <button type="button" className="button button--primary button--block button--large" disabled={busy} onClick={handleConfirm}>
        確認會到
      </button>
      <p className="hint">會以「{crewName}」確認這天可以進場；日期不行請打開進場連結申請改期。</p>
      <ErrorText message={error} />
    </div>
  )
}

function VisitCalendar({ visit }: { visit: CrewScheduleVisit }) {
  const offDays = visit.offDays ?? []
  if (!visit.workHours && offDays.length === 0) {
    return null
  }
  return (
    <div className="crew-schedule__calendar">
      {visit.workHours && (
        <p>
          <strong>可施工時間：</strong>
          {visit.workHours}
        </p>
      )}
      {offDays.length > 0 && (
        <p>
          <strong>不能施工：</strong>
          {offDaysText(offDays)}
        </p>
      )}
    </div>
  )
}

function CalledOffCard({ visit }: Pick<VisitCardProps, 'visit'>) {
  return (
    <li className="crew-hero" aria-label={`${visit.caseName} ${visit.trade}`}>
      <p className="crew-hero__trade">
        {visit.trade}・{visit.caseName}
        <span className="badge badge--warning">不用進場了</span>
      </p>
      <p className="crew-hero__dates crew-hero__dates--off">
        <DayRangeText startsOn={visit.startsOn} endsOn={visit.endsOn} />
      </p>
      <p>設計師取消了這次進場，不用過來。</p>
    </li>
  )
}

function VisitCard({ visit, today, crewName, onConfirm, onReportLabor, onLeave }: VisitCardProps) {
  const status = visitStatus(visit)
  const confirmable = canConfirm(visit) && !visit.labor
  const hasPrimaryAction = confirmable || visit.labor !== undefined
  return (
    <li className="crew-hero" aria-label={`${visit.caseName} ${visit.trade}`}>
      <p className="crew-hero__trade">
        {visit.trade}・{visit.caseName}
        {visit.startsOn <= today && <span className="badge badge--sent">進行中</span>}
        <span className={`badge badge--${status.badge}`}>{status.text}</span>
      </p>
      <p className="crew-hero__dates"><DayRangeText startsOn={visit.startsOn} endsOn={visit.endsOn} /></p>
      {visit.dateChange && <p className="crew-date-change">{crewDateChangeText(visit.dateChange, visit, canConfirm(visit))}</p>}
      {visit.crewToken && <VisitNews needs={visit.needs ?? []} />}
      <VisitCalendar visit={visit} />
      {visit.address && (
        <p className="crew-schedule__address">
          {visit.address}{' '}
          <a className="button button--secondary button--small no-print" href={mapHref(visit.address)} target="_blank" rel="noreferrer">
            導航
          </a>
        </p>
      )}
      {visit.labor && <CrewScheduleLabor labor={visit.labor} crewName={crewName} onReport={onReportLabor} onLeave={onLeave} />}
      {confirmable && <ConfirmVisit crewName={crewName} onConfirm={onConfirm} />}
      {visit.crewToken ? (
        <a
          className={hasPrimaryAction ? 'button button--secondary button--block' : 'button button--primary button--block button--large'}
          href={`/s/${encodeURIComponent(visit.crewToken)}`}
        >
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

function CrewScheduleView({ token, schedule, onUpdated }: Props) {
  const today = todayInTaipei()
  const finished = schedule.finished ?? []

  async function confirmVisit(visit: CrewScheduleVisit) {
    onUpdated(await crewShareApi.confirmCrewScheduleVisit(token, visit.id, schedule.crewName, seenContent(visit.fingerprint)))
  }

  async function reportLabor(visit: CrewScheduleVisit, workers: number) {
    onUpdated(await crewShareApi.reportCrewScheduleLabor(token, visit.id, { name: schedule.crewName, workers }))
  }

  async function leaveSite(visit: CrewScheduleVisit, last: boolean, seen: string) {
    onUpdated(await crewShareApi.leaveScheduledSite(token, visit.id, { name: schedule.crewName, last, seen }))
  }

  async function saveInsurance(input: CrewInsuranceInput) {
    onUpdated(await crewShareApi.setCrewScheduleInsurance(token, input))
  }

  return (
    <section className="stack">
      <p className="muted">{crewGreeting(schedule.crewName, '師傅您好')}，排程有變會自動更新。要改期或回報完工，請打開進場連結。</p>
      <UnreportedVisits visits={schedule.unreported ?? []} />
      <VisitsToFinish visits={finished} />
      <CalendarSubscribe token={token} />
      {schedule.visits.length === 0 ? (
        <p className="empty">目前沒有排定的進場，有新的會出現在這裡。</p>
      ) : (
        <ul className="stack crew-schedule" aria-label="接下來的進場">
          {schedule.visits.map((visit) =>
            visit.calledOff ? (
              <CalledOffCard key={visit.id} visit={visit} />
            ) : (
              <VisitCard key={visit.id} visit={visit} today={today} crewName={schedule.crewName} onConfirm={() => confirmVisit(visit)} onReportLabor={(workers) => reportLabor(visit, workers)} onLeave={(last, seen) => leaveSite(visit, last, seen)} />
            ),
          )}
        </ul>
      )}
      <VisitsWithNothingUrgent visits={finished} />
      <CrewScheduleInsurance insurance={schedule.insurance ?? { expiresOn: '', note: '' }} onSave={saveInsurance} />
    </section>
  )
}

export default CrewScheduleView
