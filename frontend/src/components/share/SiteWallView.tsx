import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import type { ShareSiteWall, SiteWallTrade } from '../../api/types.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { doorPending } from '../../lib/doors.ts'
import { airconPending } from '../../lib/aircons.ts'
import { lightPending } from '../../lib/lights.ts'
import { closedDays, comingVisits, offDaysAhead, onSiteToday, openLists } from '../../lib/siteWall.ts'
import { workTimes, workTimesLine } from '../../lib/workTimes.ts'
import CabinetSpec from '../CabinetSpec.tsx'
import TradeIcon from '../TradeIcon.tsx'
import DoorLineText from './DoorLineText.tsx'
import { CabinetPicture, PicturedLine } from './ItemPictures.tsx'
import AirconLineText from './AirconLineText.tsx'
import LightLineText from './LightLineText.tsx'
import OutletLineText from './OutletLineText.tsx'
import '../../styles/needs.css'
import '../../styles/site-wall-share.css'
import { formatDayRange } from '../../lib/dateText.ts'

function Spaces<T extends { id: number; space: string }>({ title, lines, show }: { title: string; lines: T[]; show: (line: T) => ReactNode }) {
  return (
    lines.length > 0 && (
      <section className="stack" aria-label={title}>
        <h3>{title}</h3>
        {groupBySpace(lines).map((group) => (
          <div key={group.space}>
            <h4>{group.space}</h4>
            <ul className="group">
              {group.lines.map((line) => (
                <li key={line.id} className="group__item">
                  {show(line)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    )
  )
}

function whenText({ visits }: SiteWallTrade): string {
  const coming = visits.filter(({ done }) => !done)
  return coming.length > 0 ? coming.map(({ startsOn, endsOn }) => formatDayRange(startsOn, endsOn)).join('、') : '做完了'
}

function TradeFold({ trade, opened, working }: { trade: SiteWallTrade; opened: boolean; working: boolean }) {
  const open = openLists(trade)
  const heading = (
    <>
      <span className="wall-scan__trade trade-name">
        <TradeIcon trade={trade.trade} />
        {trade.trade}
        {working && <span className="wall-scan__now">今天</span>}
      </span>
      <span className="wall-scan__days">{whenText(trade)}</span>
    </>
  )
  if (trade.standards.length + trade.outlets.length + trade.lights.length + trade.doors.length + trade.aircons.length + trade.cabinets.length === 0 && !open) {
    return <li className="wall-scan__row">{heading}</li>
  }
  return (
    <li>
      <details open={opened || undefined}>
        <summary className="wall-scan__row">{heading}</summary>
        <div className="stack wall-scan__more">
          {trade.standards.length > 0 && (
            <section aria-label="施工要求">
              <h3>施工要求</h3>
              <ol>
                {trade.standards.map((standard) => (
                  <li key={standard}>{standard}</li>
                ))}
              </ol>
            </section>
          )}
          {open && <p className="text-danger">{open}還有沒定案的，這裡沒寫的先不要做，問設計師。</p>}
          <Spaces title="開關插座" lines={trade.outlets} show={(line) => <OutletLineText line={line} />} />
          <Spaces title="燈具" lines={trade.lights.filter((line) => !lightPending(line))} show={(line) => <LightLineText line={line} />} />
          <Spaces title="室內門" lines={trade.doors.filter((line) => !doorPending(line))} show={(line) => <DoorLineText line={line} />} />
          <Spaces title="冷氣" lines={trade.aircons.filter((line) => !airconPending(line))} show={(line) => <AirconLineText line={line} />} />
          <Spaces
            title="櫃體"
            lines={trade.cabinets}
            show={(line) => (
              <PicturedLine picture={<CabinetPicture cabinet={line} />}>
                <CabinetSpec cabinet={line} />
                {line.note && <p className="muted">備註：{line.note}</p>}
              </PicturedLine>
            )}
          />
        </div>
      </details>
    </li>
  )
}

function SiteWallView({ wall }: { wall: ShareSiteWall }) {
  const { search } = useLocation()
  const scanned = Number(new URLSearchParams(search).get('v'))
  if (wall.ended) {
    return <p className="notice notice--done">這個工地已經完工，沒有要進場的工班了。</p>
  }
  const today = todayInTaipei()
  const visits = comingVisits(wall.trades)
  const ahead = offDaysAhead(wall.workCalendar, visits, today)
  const closed = [closedDays(wall.workCalendar), ahead.days.join('、')].filter(Boolean).join('；')
  const own = (trade: SiteWallTrade) => trade.visits.some(({ id }) => id === scanned)
  const trades = [...wall.trades].sort((a, b) => Number(own(b)) - Number(own(a)))
  return (
    <div className="stack wall-scan">
      <p className="notice">這是最新日期，和牆上不同時看這裡。</p>
      <section className="card stack" aria-label="施工時間">
        <p>
          <strong>可以施工：</strong>
          {workTimesLine(workTimes(wall.workCalendar, wall.workHours)) || '先問設計師'}
        </p>
        {closed && (
          <p>
            <strong>不能施工：</strong>
            {closed}
          </p>
        )}
      </section>
      <section className="card" aria-labelledby="wall-scan-title">
        <h2 id="wall-scan-title">進場日期</h2>
        {trades.length > 0 ? (
          <ul className="wall-scan__list">
            {trades.map((trade) => (
              <TradeFold key={trade.trade} trade={trade} opened={own(trade)} working={onSiteToday(trade.visits, wall.workCalendar, today)} />
            ))}
          </ul>
        ) : (
          <p className="muted">設計師還沒排好日期。</p>
        )}
      </section>
      <p className="hint">你是這裡的師傅？圖面、回報完工和工錢，看設計師用 LINE 傳給你的進場通知。</p>
    </div>
  )
}

export default SiteWallView
