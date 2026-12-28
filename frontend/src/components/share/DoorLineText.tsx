import type { DoorInput } from '../../api/types.ts'
import { doorDetails, doorNameText, doorSizeText, fittingsMissing, isRequestedDoor, swingText } from '../../lib/doors.ts'
import { specsText } from '../../lib/sharedSpecs.ts'
import '../../styles/outlets.css'

function DoorLineText({ line }: { line: DoorInput }) {
  if (isRequestedDoor(line)) {
    return (
      <p className="outlet-line">
        <span className="group__title">{line.place}</span>
        <span className="outlet-line__height">設計師整理中</span>
      </p>
    )
  }
  const { note, ...spec } = line
  const details = specsText(doorDetails({ ...spec, note: '' }))
  return (
    <>
      <p className="outlet-line">
        <span className="group__title">{doorNameText(line)}</span>
        <span className="outlet-line__height">{doorSizeText(line)}</span>
      </p>
      {line.place && <p className="outlet-line__purpose">{line.place}</p>}
      <p className="outlet-line__purpose">{swingText(line)}</p>
      {fittingsMissing(line) && <p className="outlet-line__purpose">{fittingsMissing(line)}</p>}
      {details && <p className="outlet-line__purpose muted">{details}</p>}
      {note && <p className="muted pre-wrap">備註：{note}</p>}
    </>
  )
}

export default DoorLineText
