import type { NeighborNotice } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { noisyLines, type NoticeText } from '../../lib/neighborNotice.ts'
import { shortDay, weekdayOf } from '../../lib/siteWall.ts'
import { workTimes } from '../../lib/workTimes.ts'
import TradeIcon from '../TradeIcon.tsx'
import FittedSheet from './FittedSheet.tsx'
import PaperEdit, { type PaperAction } from './PaperEdit.tsx'
import SheetHead from './SheetHead.tsx'

export type NoticeEdits = { place: PaperAction; period: PaperAction; times: PaperAction; noisy: PaperAction; contact: PaperAction }

type Props = { notice: NeighborNotice; text: NoticeText; today: string; edits?: NoticeEdits }

function Day({ date }: { date: string }) {
  return (
    <span className="notice-day">
      {shortDay(date)}
      <small>（{weekdayOf(date)}）</small>
    </span>
  )
}

function DayRange({ from, to }: { from: string; to: string }) {
  return (
    <span className="notice-range">
      <Day date={from} />
      {to !== from && (
        <>
          ～<wbr />
          <Day date={to} />
        </>
      )}
    </span>
  )
}

function NoticeSheet({ notice, text, today, edits }: Props) {
  const { days, hours, closed } = workTimes(notice.workCalendar, notice.workHours)
  const noisy = noisyLines(notice.noise)
  const years = [...new Set([notice.from, notice.to].map((date) => date.slice(0, 4)))].join('～')
  return (
    <FittedSheet label="給鄰居的施工公告" className="notice-sheet">
      <SheetHead title="施工公告" place={text.place} edit={edits?.place} />
      <section className="notice-period">
        <h3>施工期間（{years} 年）</h3>
        <p>
          <DayRange from={notice.from} to={notice.to} />
        </p>
        <PaperEdit name="改施工期間" action={edits?.period} />
      </section>
      <dl className="wall-times">
        <div>
          <dt>施工時間</dt>
          <dd>
            {days && <strong>{days}</strong>}
            {hours ? <strong>{hours}</strong> : edits && <strong className="paper-empty">幾點到幾點？</strong>}
            <PaperEdit name="改施工時間" action={edits?.times} />
          </dd>
        </div>
        {closed && (
          <div>
            <dt>不施工</dt>
            <dd>
              <strong>{closed}</strong>
            </dd>
          </div>
        )}
      </dl>
      {(noisy.length > 0 || (edits && notice.noise.length > 0)) && (
        <section className={`notice-noisy${noisy.length === 0 ? ' no-print' : ''}`}>
          <h3>聲音比較大的日子（大約）</h3>
          {noisy.length === 0 && <p className="paper-empty">沒有，紙上不會印這一段</p>}
          <table>
            <tbody>
              {noisy.map(({ trade, ranges }) => (
                <tr key={trade}>
                  <th scope="row">
                    <TradeIcon trade={trade} />
                    {trade}
                  </th>
                  <td>
                    {ranges.map((range) => (
                      <DayRange key={range.from} {...range} />
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <PaperEdit name="改會吵的日子" action={edits?.noisy} />
        </section>
      )}
      <footer className="notice-foot">
        <p>施工期間造成不便，請多包涵。日期可能會依現場調整。</p>
        <div className="notice-foot__contact">
          <span>有事請找 {text.contactName && <strong>{text.contactName}</strong>}</span>
          {text.contactPhone || !edits ? <strong className="notice-foot__phone">{text.contactPhone}</strong> : <strong className="paper-empty">你的電話？</strong>}
          <PaperEdit name="改聯絡人" action={edits?.contact} />
        </div>
        <span className="notice-foot__printed">{slashDate(today)} 印</span>
      </footer>
    </FittedSheet>
  )
}

export default NoticeSheet
