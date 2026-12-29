import type { CrewAirconLine, ShareCrewAircons } from '../../api/types.ts'
import { airconMissing, airconPending, airconsTotalText } from '../../lib/aircons.ts'
import { isRequestedAircon } from '../../lib/airconUnits.ts'
import AirconLineText from './AirconLineText.tsx'
import { confirmedStanding } from '../../lib/crewStanding.ts'
import CrewListFold from './CrewListFold.tsx'

const words = { waiting: '業主還沒確認冷氣的位置和大小，先不要配管、拉冷氣的電。確認後，這裡會列出每一台。', hold: '先不要配管、拉冷氣的電' }

function pendingText(line: CrewAirconLine): string {
  if (!airconPending(line)) {
    return ''
  }
  if (line.checking) {
    return '業主有補充，等設計師確認後再做這一台'
  }
  if (isRequestedAircon(line)) {
    return '業主想加，設計師還沒定規格，先不要做'
  }
  return `${airconMissing(line).join('、')}還沒定，先不要做`
}

function CrewAircons({ aircons, changed }: { aircons?: ShareCrewAircons; changed: boolean }) {
  if (!aircons) {
    return null
  }
  const { lines } = aircons
  return (
    <CrewListFold
      id="crew-aircons-title"
      shape="aircons"
      title="冷氣"
      standing={confirmedStanding(aircons, lines.filter(airconPending).length, words)}
      changed={changed}
      intro={lines.length > 0 && airconsTotalText(lines)}
      lines={lines}
      show={(line) => <AirconLineText line={line} />}
      waitsFor={pendingText}
      hint="封天花板前先試排水、確認管線位置；現場走不過去或位置有衝突，請直接 LINE 設計師。"
    />
  )
}

export default CrewAircons
