import type { CrewOutletLine, ShareCrewOutlets } from '../../api/types.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { formatDate } from '../../lib/format.ts'
import { outletPending, outletsTotalText } from '../../lib/outlets.ts'
import OutletLineText from './OutletLineText.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

type Standing = { meta: string; tone?: 'danger'; text: string }

function standingOf({ lines, confirmedAt, revising }: ShareCrewOutlets): Standing {
  if (revising) {
    return { meta: '設計師正在修改', tone: 'danger', text: '設計師正在修改，數量和高度可能會改，先不要開槽配線。下面是上次傳給業主的內容。' }
  }
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'danger', text: '業主還沒確認，數量和高度可能會改，先不要開槽配線' }
  }
  const pending = lines.filter(outletPending).length
  const text = `業主 ${formatDate(confirmedAt)} 確認`
  return pending > 0 ? { meta: `業主已確認，${pending} 項待定`, tone: 'danger', text: `${text}，標紅字的還沒定案，先不要做` } : { meta: '業主已確認', text }
}

function pendingText({ checking }: CrewOutletLine): string {
  return checking ? '業主有補充，等設計師確認後再做這一項' : '業主想加，設計師還沒定規格，先不要做這一項'
}

function CrewOutlets({ outlets, changed }: { outlets?: ShareCrewOutlets; changed: boolean }) {
  if (!outlets) {
    return null
  }
  const { lines } = outlets
  const { meta, tone, text } = standingOf(outlets)
  return (
    <ShareFold id="crew-outlets-title" title="開關插座" meta={meta} metaTone={tone} open={changed}>
      <p className={tone ? 'text-danger' : 'muted'}>{text}</p>
      {lines.length === 0 && <p>目前沒有列出項目，請 LINE 問設計師。</p>}
      {lines.length > 0 && <p>高度從完成的地板往上量。{outletsTotalText(lines)}</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <OutletLineText line={line} />
                {outletPending(line) && <p className="text-danger">{pendingText(line)}</p>}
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
