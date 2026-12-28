import type { NeighborNotice } from '../../api/types.ts'
import { slashDate } from '../../lib/dateText.ts'
import { noisyLines, type NoticeText } from '../../lib/neighborNotice.ts'
import { shortDay, weekdayOf } from '../../lib/siteWall.ts'
import { workTimes } from '../../lib/workTimes.ts'
import FittedSheet from './FittedSheet.tsx'
import SheetHead from './SheetHead.tsx'

type Props = { notice: NeighborNotice; text: NoticeText; today: string }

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

function NoticeSheet({ notice, text, today }: Props) {
  const { days, hours, closed } = workTimes(notice.workCalendar, notice.workHours)
  const noisy = noisyLines(notice.noise)
  const years = [...new Set([notice.from, notice.to].map((date) => date.slice(0, 4)))].join('～')
  return (
    <FittedSheet label="給鄰居的施工公告" className="notice-sheet">
      <SheetHead title="施工公告" place={text.place} />
      <section className="notice-period">
        <h3>施工期間（{years} 年）</h3>
        <p>
          <DayRange from={notice.from} to={notice.to} />
        </p>
      </section>
      <dl className="wall-times">
        <div>
          <dt>施工時間</dt>
          <dd>
            {days && <strong>{days}</strong>}
            {hours && <strong>{hours}</strong>}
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
      {noisy.length > 0 && (
        <section className="notice-noisy">
          <h3>聲音比較大的日子（大約）</h3>
          <table>
            <tbody>
              {noisy.map(({ trade, ranges }) => (
                <tr key={trade}>
                  <th scope="row">{trade}</th>
                  <td>
                    {ranges.map((range) => (
                      <DayRange key={range.from} {...range} />
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <footer className="notice-foot">
        <p>施工期間造成不便，請多包涵。日期可能會依現場調整。</p>
        <div className="notice-foot__contact">
          <span>有事請找 {text.contactName && <strong>{text.contactName}</strong>}</span>
          <strong className="notice-foot__phone">{text.contactPhone}</strong>
        </div>
        <span className="notice-foot__printed">{slashDate(today)} 印</span>
      </footer>
    </FittedSheet>
  )
}

export default NoticeSheet
