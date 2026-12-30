import type { CrewLightLine, ShareCrewLights } from '../../api/types.ts'
import { isRequestedLight, lightMissing, lightPending, lightsTotalText } from '../../lib/lights.ts'
import { confirmedStanding } from '../../lib/crewStanding.ts'
import CrewListFold from './CrewListFold.tsx'
import { LightTotals } from './EquipmentSymbols.tsx'
import LightLineText from './LightLineText.tsx'

const words = { waiting: '業主還沒確認種類和數量，先不要開孔裝燈。確認後，這裡會列出每個空間的燈。', hold: '先不要開孔裝燈' }

function pendingText(line: CrewLightLine): string {
  if (!lightPending(line)) {
    return lightMissing(line).length > 0 ? `${lightMissing(line).join('、')}還沒定，買燈前先問設計師` : ''
  }
  if (line.checking) {
    return '業主有補充，等設計師確認後再裝這一項'
  }
  return isRequestedLight(line) ? '業主想加，設計師還沒定規格，先不要做這一項' : '長度還沒定，先不要裁'
}

function CrewLights({ lights, changed }: { lights?: ShareCrewLights; changed: boolean }) {
  if (!lights) {
    return null
  }
  const { lines } = lights
  return (
    <CrewListFold
      id="crew-lights-title"
      shape="lights"
      title="燈具"
      standing={confirmedStanding(lights, lines.filter(lightPending).length, words, lines.filter((line) => !lightPending(line) && lightMissing(line).length > 0).length)}
      changed={changed}
      intro={lightsTotalText(lines) && <LightTotals lines={lines} />}
      lines={lines}
      show={(line) => <LightLineText line={line} />}
      waitsFor={pendingText}
      hint="開孔前先對一下燈的實際尺寸；現場做不到或位置有衝突，請直接 LINE 設計師。"
    />
  )
}

export default CrewLights
