import type { CrewLightLine, ShareCrewLights } from '../../api/types.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { formatDate } from '../../lib/format.ts'
import { isRequestedLight, lightPending, lightsTotalText } from '../../lib/lights.ts'
import LightLineText from './LightLineText.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

type Standing = { meta: string; tone?: 'danger'; text: string }

function standingOf({ lines, confirmedAt, version, revising }: ShareCrewLights): Standing {
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'danger', text: '業主還沒確認種類和數量，先不要開孔裝燈。確認後，這裡會列出每個空間的燈。' }
  }
  const confirmed = `業主 ${formatDate(confirmedAt)} 確認的第 ${version} 版`
  if (revising) {
    return { meta: '設計師正在修改', tone: 'danger', text: `設計師正在修改，先不要開孔裝燈。下面還是${confirmed}。` }
  }
  const pending = lines.filter(lightPending).length
  return pending > 0 ? { meta: `業主已確認，${pending} 項待定`, tone: 'danger', text: `${confirmed}，標紅字的還沒定案，先不要做` } : { meta: '業主已確認', text: confirmed }
}

function pendingText(line: CrewLightLine): string {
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
  const { meta, tone, text } = standingOf(lights)
  return (
    <ShareFold id="crew-lights-title" title="燈具" meta={meta} metaTone={tone} open={changed}>
      <p className={tone ? 'text-danger' : 'muted'}>{text}</p>
      {lines.length > 0 && <p>{lightsTotalText(lines)}</p>}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <LightLineText line={line} />
                {lightPending(line) && <p className="text-danger">{pendingText(line)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="hint">開孔前先對一下燈的實際尺寸；現場做不到或位置有衝突，請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewLights
