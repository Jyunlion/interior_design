import { Fragment, type ReactNode } from 'react'
import type { SiteWallDesk, SiteWallVisit } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { closedDays, comingVisits, offDaysAhead, openDays, shortDay, weekdayOf } from '../../lib/siteWall.ts'
import WallQr from './WallQr.tsx'

const stripes = Array.from({ length: 27 }, (_, index) => `M${index * 40} 0h20l-20 20h-20z`).join('')

function WarningTape() {
  return (
    <svg className="wall-tape" viewBox="0 0 1040 20" aria-hidden="true" focusable="false">
      <path d={stripes} />
    </svg>
  )
}

export function SheetHead({ title, place, aside }: { title: string; place: string; aside?: ReactNode }) {
  return (
    <header className="wall-head">
      <WarningTape />
      <div className="wall-head__names">
        <h2>{title}</h2>
        <div className="wall-head__aside">
          {place && <strong>{place}</strong>}
          {aside}
        </div>
      </div>
    </header>
  )
}

export function VisitDays({ startsOn, endsOn }: Pick<SiteWallVisit, 'startsOn' | 'endsOn'>) {
  return (
    <span className="wall-days">
      {[startsOn, ...(endsOn === startsOn ? [] : [endsOn])].map((day, index) => (
        <span key={day}>
          {index > 0 && <span className="wall-days__to">～</span>}
          {shortDay(day)}
          <small>（{weekdayOf(day)}）</small>
        </span>
      ))}
    </span>
  )
}

export function WorkTimes({ desk, today }: { desk: SiteWallDesk; today: string }) {
  const { workCalendar, workHours } = desk
  const closed = closedDays(workCalendar)
  const ahead = offDaysAhead(workCalendar, comingVisits(desk.trades), today)
  return (
    <dl className="wall-times">
      <div>
        <dt>可以施工</dt>
        <dd>
          <strong>{openDays(workCalendar) || '先問設計師'}</strong>
          {workHours && <strong>{workHours}</strong>}
        </dd>
      </div>
      {(closed || ahead.days.length > 0) && (
        <div>
          <dt>不能施工</dt>
          <dd>
            {closed && <strong>{closed}</strong>}
            {ahead.days.length > 0 && (
              <span>
                {ahead.days.map((day, index) => (
                  <Fragment key={day}>
                    {index > 0 && <wbr />}
                    <span className="wall-times__day">
                      {day}
                      {index < ahead.days.length - 1 && '、'}
                    </span>
                  </Fragment>
                ))}
                {ahead.more > 0 && '…（掃碼看全部）'}
              </span>
            )}
          </dd>
        </div>
      )}
    </dl>
  )
}

export function SheetFoot({ desk, url, today }: { desk: SiteWallDesk; url: string; today: string }) {
  const { name, phone, lineId } = desk.studio
  return (
    <footer className="wall-foot">
      {url && <WallQr url={url} label="QR code，掃描看最新日期" />}
      <div className="wall-foot__scan">
        <strong>{url ? '掃碼看最新日期' : '日期可能會改'}</strong>
        <span>{url ? '日期可能會改，以掃到的為準' : '進場前先問設計師'}</span>
        <span>{slashDate(today)} 印</span>
      </div>
      {(name || phone || lineId) && (
        <div className="wall-foot__contact">
          <span>有問題找設計師</span>
          {name && <strong>{name}</strong>}
          {phone && <strong className="wall-foot__phone">{phone}</strong>}
          {lineId && <span>LINE：{lineId}</span>}
        </div>
      )}
    </footer>
  )
}
