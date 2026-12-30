import type { CrewCabinetLine, ShareCrewCabinets } from '../../api/types.ts'
import { cabinetPending, cabinetsForTrade, cabinetTotals, isRequested } from '../../lib/cabinets.ts'
import { groupBySpace, listDetail } from '../../lib/clientList.ts'
import { formatDate } from '../../lib/format.ts'
import { standingClass, type Standing } from '../../lib/crewStanding.ts'
import CabinetSpec from '../CabinetSpec.tsx'
import CrewIcon from './CrewIcon.tsx'
import { CabinetPicture, PicturedLine } from './ItemPictures.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

function standingOf({ confirmedAt, version, revising }: ShareCrewCabinets, own: CrewCabinetLine[], share: string): Standing {
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'stop', text: '業主還沒確認尺寸和材質，先不要下料。確認後，這裡會列出每一座櫃子。' }
  }
  const confirmed = `業主 ${formatDate(confirmedAt)} 確認的第 ${version} 版`
  if (revising) {
    return { meta: '設計師正在修改', tone: 'revising', text: `設計師正在修改，先不要下料。下面還是${confirmed}。` }
  }
  const pending = own.filter(cabinetPending).length
  return pending > 0 ? { meta: `業主已確認，${pending} 座待定`, tone: 'part', text: `${confirmed}，標紅字的還沒定案，先不要下料` } : { meta: `業主已確認${share}`, text: confirmed }
}

function pendingText(line: CrewCabinetLine): string {
  if (line.checking) {
    return '業主有補充，等設計師確認後再下料'
  }
  return isRequested(line) ? '業主想加，設計師還沒定規格，先不要做' : '尺寸還沒定，先不要下料'
}

function CabinetsBySpace({ lines }: { lines: CrewCabinetLine[] }) {
  return groupBySpace(lines).map((group) => (
    <section key={group.space} className="need-group" aria-label={group.space}>
      <h3>{group.space}</h3>
      <ul className="group">
        {group.lines.map((line) => (
          <li key={line.id} className="group__item">
            <PicturedLine picture={<CabinetPicture cabinet={line} />}>
              <CabinetSpec cabinet={line} />
              {line.note && <p className="muted pre-wrap">備註：{line.note}</p>}
              {cabinetPending(line) && <p className="text-danger">{pendingText(line)}</p>}
            </PicturedLine>
          </li>
        ))}
      </ul>
    </section>
  ))
}

function CabinetShare({ title, hint, lines }: { title: string; hint?: string; lines: CrewCabinetLine[] }) {
  return (
    lines.length > 0 && (
      <section className="stack" aria-label={title}>
        <p>
          <strong>{title}</strong> {hint ?? cabinetTotals(lines)}
        </p>
        <CabinetsBySpace lines={lines} />
      </section>
    )
  )
}

function CrewCabinets({ cabinets, trade, changed }: { cabinets?: ShareCrewCabinets; trade: string; changed: boolean }) {
  if (!cabinets) {
    return null
  }
  const { lines } = cabinets
  const { mine, unclear, others } = cabinetsForTrade(lines, trade)
  const shared = unclear.length + others.length > 0
  const { meta, tone, text } = standingOf(cabinets, [...mine, ...unclear], shared ? `，你要做 ${mine.length} 座` : '')
  return (
    <ShareFold icon={<CrewIcon shape="cabinets" />} id="crew-cabinets-title" title="櫃體" meta={meta} metaTone={tone} detail={listDetail(lines)} changed={changed}>
      <p className={standingClass(tone)}>{text}</p>
      {lines.length > 0 && (
        <p>
          尺寸單位是公分，下料前請再到現場量過。{!shared && `合計：${cabinetTotals(lines)}`}
        </p>
      )}
      {shared ? <CabinetShare title="你要做的" lines={mine} /> : <CabinetsBySpace lines={lines} />}
      <CabinetShare title="還不確定誰做的" hint="請先 LINE 問設計師" lines={unclear} />
      {others.length > 0 && (
        <details className="cabinet-more">
          <summary>
            其他人做的 {others.length} 座：{cabinetTotals(others)}
          </summary>
          <CabinetsBySpace lines={others} />
        </details>
      )}
      <p className="hint">現場尺寸和表上不同，先不要下料，請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewCabinets
