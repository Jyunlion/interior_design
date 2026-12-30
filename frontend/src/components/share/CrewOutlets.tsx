import type { CrewOutletLine, ShareCrewOutlets } from '../../api/types.ts'
import { formatDate } from '../../lib/format.ts'
import { heightUndecided, outletPending, outletsTotalText, requestedKind } from '../../lib/outlets.ts'
import type { Standing } from '../../lib/crewStanding.ts'
import CrewListFold from './CrewListFold.tsx'
import { OutletTotals } from './EquipmentSymbols.tsx'
import OutletLineText from './OutletLineText.tsx'

function standingOf({ lines, confirmedAt, revising }: ShareCrewOutlets): Standing {
  if (revising) {
    return { meta: '設計師正在修改', tone: 'revising', text: '設計師正在修改，數量和高度可能會改，先不要開槽配線。下面是上次傳給業主的內容。' }
  }
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'stop', text: '業主還沒確認，數量和高度可能會改，先不要開槽配線' }
  }
  const pending = lines.filter(outletPending).length
  const text = `業主 ${formatDate(confirmedAt)} 確認`
  return pending > 0 ? { meta: `業主已確認，${pending} 項待定`, tone: 'part', text: `${text}，標紅字的還沒定案，先不要做` } : { meta: '業主已確認', text }
}

function pendingText(line: CrewOutletLine): string {
  if (!outletPending(line)) {
    return ''
  }
  if (line.checking) {
    return '業主有補充，等設計師確認後再做這一項'
  }
  return heightUndecided(line) && line.kind !== requestedKind ? '高度還沒定，先不要開槽' : '業主想加，設計師還沒定規格，先不要做這一項'
}

function CrewOutlets({ outlets, changed }: { outlets?: ShareCrewOutlets; changed: boolean }) {
  if (!outlets) {
    return null
  }
  const { lines } = outlets
  return (
    <CrewListFold
      id="crew-outlets-title"
      shape="outlets"
      title="開關插座"
      standing={standingOf(outlets)}
      changed={changed}
      intro={
        lines.length > 0 ? (
          <>
            高度從完成的地板往上量。
            {outletsTotalText(lines) && <OutletTotals lines={lines} />}
          </>
        ) : (
          '目前沒有列出項目，請 LINE 問設計師。'
        )
      }
      lines={lines}
      show={(line) => <OutletLineText line={line} />}
      waitsFor={pendingText}
      hint="現場做不到或位置有衝突，先不要施作，請直接 LINE 設計師。"
    />
  )
}

export default CrewOutlets
