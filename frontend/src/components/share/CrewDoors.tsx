import type { CrewDoorLine, ShareCrewDoors } from '../../api/types.ts'
import { doorMissing, doorPending, doorSizeMissing, doorsTotalText, isRequestedDoor, swingHint } from '../../lib/doors.ts'
import { confirmedStanding } from '../../lib/crewStanding.ts'
import CrewListFold from './CrewListFold.tsx'
import DoorLineText from './DoorLineText.tsx'

const words = { waiting: '業主還沒確認尺寸和開向，先不要做門框、訂門。確認後，這裡會列出每一樘門。', hold: '先不要做門框、訂門' }

function pendingText(line: CrewDoorLine): string {
  if (!doorPending(line)) {
    return doorMissing(line).length > 0 ? `${doorMissing(line).join('、')}還沒定，門框可以先做，訂門前先問設計師` : ''
  }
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
  return (
    <CrewListFold
      id="crew-doors-title"
      shape="doors"
      title="室內門"
      standing={confirmedStanding(doors, lines.filter(doorPending).length, words, lines.filter((line) => !doorPending(line) && doorMissing(line).length > 0).length)}
      changed={changed}
      intro={lines.length > 0 && `${doorsTotalText(lines)}。尺寸是門洞，單位公分。${swingHint}`}
      lines={lines}
      show={(line) => <DoorLineText line={line} />}
      waitsFor={pendingText}
      hint="做門框、訂門前請到現場再量一次；尺寸不同或開向會卡到東西，請直接 LINE 設計師。"
    />
  )
}

export default CrewDoors
