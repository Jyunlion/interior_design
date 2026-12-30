import type { SiteWallDesk } from '../../api/types.ts'
import { barsOf, comingVisits, onSiteToday, scanUrl } from '../../lib/siteWall.ts'
import TradeIcon from '../TradeIcon.tsx'
import FittedSheet from './FittedSheet.tsx'
import PaperEdit from './PaperEdit.tsx'
import SheetHead from './SheetHead.tsx'
import { SheetFoot, VisitDays, WorkTimes, type WallEdits } from './SheetParts.tsx'

type Props = { desk: SiteWallDesk; place: string; notes: string[]; today: string; edits?: WallEdits }

function WholeSiteSheet({ desk, place, notes, today, edits }: Props) {
  const visits = comingVisits(desk.trades)
  const bars = barsOf(visits)
  return (
    <FittedSheet label="整個工地的施工單">
      <SheetHead title="工地施工單" place={place} edit={edits?.place} />
      <WorkTimes desk={desk} today={today} edit={edits?.times} />
      {visits.length > 0 && (
        <table className="wall-visits">
          <thead>
            <tr>
              <th scope="col">工種</th>
              <th scope="col">進場日期</th>
              <th scope="col">
                先後
                <PaperEdit name="改進場日期" action={edits?.dates} />
              </th>
            </tr>
          </thead>
          <tbody>
            {visits.map((visit, index) => (
              <tr key={visit.id} className={onSiteToday([visit], desk.workCalendar, today) ? 'wall-visits__today' : undefined}>
                <th scope="row">
                  <TradeIcon trade={visit.trade} />
                  {visit.trade}
                </th>
                <td>
                  <VisitDays {...visit} />
                </td>
                <td className="wall-visits__track">
                  <span className="wall-visits__bar" style={{ marginLeft: `${bars[index].left}%`, width: `${bars[index].width}%` }} />
                  {onSiteToday([visit], desk.workCalendar, today) && <span className="wall-visits__now no-print">今天</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {notes.length > 0 && (
        <section className="wall-notes">
          <h3>工地須知</h3>
          <ol>
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ol>
          <PaperEdit name="改工地須知" action={edits?.notes} />
        </section>
      )}
      <SheetFoot desk={desk} url={desk.link.token && scanUrl(desk.link.token)} today={today} edits={edits} />
    </FittedSheet>
  )
}

export default WholeSiteSheet
