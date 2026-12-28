import type { DoorInput } from '../api/types.ts'
import { doorDetails, doorSpecText } from '../lib/doors.ts'
import { specsText } from '../lib/sharedSpecs.ts'

function DoorSpec({ door }: { door: DoorInput }) {
  const details = specsText(doorDetails(door))
  return (
    <>
      {doorSpecText(door)}
      {details && <span className="muted">（{details}）</span>}
    </>
  )
}

export default DoorSpec
