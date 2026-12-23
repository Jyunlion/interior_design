import type { CrewCabinetLine, ShareCrewCabinets } from '../../api/types.ts'
import { cabinetPending, cabinetTotals, isRequested } from '../../lib/cabinets.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { formatDate } from '../../lib/format.ts'
import CabinetSpec from '../CabinetSpec.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

type Standing = { meta: string; tone?: 'danger'; text: string }

function standingOf({ lines, confirmedAt, version, revising }: ShareCrewCabinets): Standing {
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'danger', text: '業主還沒確認尺寸和材質，先不要下料。確認後，這裡會列出每一座櫃子。' }
  }
  const confirmed = `業主 ${formatDate(confirmedAt)} 確認的第 ${version} 版`
  if (revising) {
    return { meta: '設計師正在修改', tone: 'danger', text: `設計師正在修改，先不要下料。下面還是${confirmed}。` }
  }
  const pending = lines.filter(cabinetPending).length
  return pending > 0 ? { meta: `業主已確認，${pending} 座待定`, tone: 'danger', text: `${confirmed}，標紅字的還沒定案，先不要下料` } : { meta: '業主已確認', text: confirmed }
}

function pendingText(line: CrewCabinetLine): string {
  if (line.checking) {
    return '業主有補充，等設計師確認後再下料'
  }
  return isRequested(line) ? '業主想加，設計師還沒定規格，先不要做' : '尺寸還沒定，先不要下料'
}

function CrewCabinets({ cabinets, changed }: { cabinets?: ShareCrewCabinets; changed: boolean }) {
  if (!cabinets) {
    return null
  }
  const { lines } = cabinets
  const { meta, tone, text } = standingOf(cabinets)
  return (
    <ShareFold id="crew-cabinets-title" title="櫃體" meta={meta} metaTone={tone} open={changed}>
      <p className={tone ? 'text-danger' : 'muted'}>{text}</p>
      {lines.length > 0 && <p>尺寸單位是公分，下料前請再到現場量過。合計：{cabinetTotals(lines)}</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <CabinetSpec cabinet={line} />
                {line.note && <p className="muted pre-wrap">備註：{line.note}</p>}
                {cabinetPending(line) && <p className="text-danger">{pendingText(line)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="hint">現場尺寸和表上不同，先不要下料，請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewCabinets
