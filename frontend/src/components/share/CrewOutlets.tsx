import type { ShareCrewOutlets } from '../../api/types.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { formatDate } from '../../lib/format.ts'
import { outletTotals } from '../../lib/outlets.ts'
import OutletLineText from './OutletLineText.tsx'
import ShareFold from './ShareFold.tsx'

function CrewOutlets({ outlets, changed }: { outlets?: ShareCrewOutlets; changed: boolean }) {
  if (!outlets) {
    return null
  }
  const { lines, confirmedAt } = outlets
  return (
    <ShareFold id="crew-outlets-title" title="開關插座" meta={confirmedAt ? '業主已確認' : '業主還沒確認'} metaTone={confirmedAt ? undefined : 'danger'} open={changed}>
      {confirmedAt ? <p className="muted">業主 {formatDate(confirmedAt)} 確認</p> : <p className="text-danger">業主還沒確認，數量和高度可能會改，先不要開槽配線</p>}
      {lines.length === 0 && <p>目前沒有列出項目，請 LINE 問設計師。</p>}
      {lines.length > 0 && <p>高度從完成的地板往上量。合計：{outletTotals(lines)}</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <OutletLineText line={line} />
                {line.checking && <p className="text-danger">業主有補充，等設計師確認後再做這一項</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="hint">現場做不到或位置有衝突，先不要施作，請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewOutlets
