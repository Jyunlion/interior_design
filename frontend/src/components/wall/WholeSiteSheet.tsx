import type { SiteWallDesk } from '../../api/types.ts'
import { barsOf, comingVisits, scanUrl } from '../../lib/siteWall.ts'
import FittedSheet from './FittedSheet.tsx'
import SheetHead from './SheetHead.tsx'
import { SheetFoot, VisitDays, WorkTimes } from './SheetParts.tsx'

type Props = { desk: SiteWallDesk; place: string; notes: string[]; today: string }

function WholeSiteSheet({ desk, place, notes, today }: Props) {
  const visits = comingVisits(desk.trades)
  const bars = barsOf(visits)
  return (
    <FittedSheet label="整個工地的施工單">
      <SheetHead title="工地施工單" place={place} />
      <WorkTimes desk={desk} today={today} />
      {visits.length > 0 && (
        <table className="wall-visits">
          <thead>
            <tr>
              <th scope="col">工種</th>
              <th scope="col">進場日期</th>
              <th scope="col">先後</th>
            </tr>
          </thead>
          <tbody>
            {visits.map((visit, index) => (
              <tr key={visit.id}>
                <th scope="row">{visit.trade}</th>
                <td>
                  <VisitDays {...visit} />
                </td>
                <td className="wall-visits__track">
                  <span className="wall-visits__bar" style={{ marginLeft: `${bars[index].left}%`, width: `${bars[index].width}%` }} />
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
        </section>
      )}
      <SheetFoot desk={desk} url={desk.link.token && scanUrl(desk.link.token)} today={today} />
    </FittedSheet>
  )
}

export default WholeSiteSheet
