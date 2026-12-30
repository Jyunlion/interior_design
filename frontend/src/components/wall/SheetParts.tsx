import { Fragment } from 'react'
import type { SiteWallDesk, SiteWallVisit } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { comingVisits, offDaysAhead, shortDay, weekdayOf } from '../../lib/siteWall.ts'
import { workTimes } from '../../lib/workTimes.ts'
import PaperEdit, { type PaperAction } from './PaperEdit.tsx'
import WallQr from './WallQr.tsx'

export type WallEdits = { place: PaperAction; times: PaperAction; dates: PaperAction; notes: PaperAction; code: PaperAction; contact: PaperAction }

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

export function WorkTimes({ desk, today, edit }: { desk: SiteWallDesk; today: string; edit?: PaperAction }) {
  const { workCalendar, workHours } = desk
  const { days, hours, closed } = workTimes(workCalendar, workHours)
  const ahead = offDaysAhead(workCalendar, comingVisits(desk.trades), today)
  return (
    <dl className="wall-times">
      <div>
        <dt>可以施工</dt>
        <dd>
          {(days || !hours) && <strong>{days || '先問設計師'}</strong>}
          {hours && <strong>{hours}</strong>}
          <PaperEdit name="改施工時間" action={edit} />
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

export function SheetFoot({ desk, url, today, edits }: { desk: SiteWallDesk; url: string; today: string; edits?: WallEdits }) {
  const { name, phone, lineId } = desk.studio
  return (
    <footer className="wall-foot">
      {url && <WallQr url={url} label="QR code，掃描看最新日期" />}
      <div className="wall-foot__scan">
        <strong>{url ? '掃碼看最新日期' : '日期可能會改'}</strong>
        <span>{url ? '日期可能會改，以掃到的為準' : '進場前先問設計師'}</span>
        <span>{slashDate(today)} 印</span>
        <PaperEdit name="改 QR code" action={edits?.code} />
      </div>
      {(name || phone || lineId) && (
        <div className="wall-foot__contact">
          <span>有問題找設計師</span>
          {name && <strong>{name}</strong>}
          {phone && <strong className="wall-foot__phone">{phone}</strong>}
          {lineId && <span>LINE：{lineId}</span>}
          <PaperEdit name="改聯絡方式" action={edits?.contact} />
        </div>
      )}
    </footer>
  )
}
