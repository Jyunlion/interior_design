import type { DoorLine } from '../api/types.ts'
import { isRequestedDoor, requestedDoor } from '../lib/doors.ts'
import DoorSpec from './DoorSpec.tsx'
import ListVersion from './ListVersion.tsx'

function DoorVersion({ lines }: { lines: DoorLine[] }) {
  return <ListVersion lines={lines} show={(line) => (isRequestedDoor(line) ? `${requestedDoor}：${line.place}` : <DoorSpec door={line} />)} />
}

export default DoorVersion
