import type { CrewDoorLine, ShareCrewDoors } from '../../api/types.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { doorPending, doorSizeMissing, doorsTotalText, isRequestedDoor, swingHint } from '../../lib/doors.ts'
import { formatDate } from '../../lib/format.ts'
import DoorLineText from './DoorLineText.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/needs.css'

type Standing = { meta: string; tone?: 'danger'; text: string }

function standingOf({ lines, confirmedAt, version, revising }: ShareCrewDoors): Standing {
  if (!confirmedAt) {
    return { meta: '業主還沒確認', tone: 'danger', text: '業主還沒確認尺寸和開向，先不要做門框、訂門。確認後，這裡會列出每一樘門。' }
  }
  const confirmed = `業主 ${formatDate(confirmedAt)} 確認的第 ${version} 版`
  if (revising) {
    return { meta: '設計師正在修改', tone: 'danger', text: `設計師正在修改，先不要做門框、訂門。下面還是${confirmed}。` }
  }
  const pending = lines.filter(doorPending).length
  return pending > 0 ? { meta: `業主已確認，${pending} 項待定`, tone: 'danger', text: `${confirmed}，標紅字的還沒定案，先不要做` } : { meta: '業主已確認', text: confirmed }
}

function pendingText(line: CrewDoorLine): string {
  if (line.checking) {
    return '業主有補充，等設計師確認後再做這一樘'
  }
  if (isRequestedDoor(line)) {
    return '業主想加，設計師還沒定規格，先不要做'
  }
  return `${doorSizeMissing(line) ? '尺寸' : '開向'}還沒定，先不要做`
}

function CrewDoors({ doors, changed }: { doors?: ShareCrewDoors; changed: boolean }) {
  if (!doors) {
    return null
  }
  const { lines } = doors
  const { meta, tone, text } = standingOf(doors)
  return (
    <ShareFold id="crew-doors-title" title="室內門" meta={meta} metaTone={tone} open={changed}>
      <p className={tone ? 'text-danger' : 'muted'}>{text}</p>
      {lines.length > 0 && (
        <p>
          {doorsTotalText(lines)}。尺寸是門洞，單位公分。{swingHint}
        </p>
      )}
      {groupBySpace(lines).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h3>{group.space}</h3>
          <ul className="group">
            {group.lines.map((line) => (
              <li key={line.id} className="group__item">
                <DoorLineText line={line} />
                {doorPending(line) && <p className="text-danger">{pendingText(line)}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="hint">做門框、訂門前請到現場再量一次；尺寸不同或開向會卡到東西，請直接 LINE 設計師。</p>
    </ShareFold>
  )
}

export default CrewDoors
