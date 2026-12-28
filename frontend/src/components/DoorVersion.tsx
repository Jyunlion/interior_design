import type { DoorLine } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import { isRequestedDoor, requestedDoor } from '../lib/doors.ts'
import DoorSpec from './DoorSpec.tsx'

function DoorVersion({ lines }: { lines: DoorLine[] }) {
  return (
    <dl className="need-version">
      {groupBySpace(lines).map((group) => (
        <div key={group.space}>
          <dt>{group.space}</dt>
          {group.lines.map((line) => (
            <dd key={line.id}>
              {isRequestedDoor(line) ? `${requestedDoor}：${line.place}` : <DoorSpec door={line} />}
              {line.clientNote && <span className="muted">業主備註：{line.clientNote}</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

export default DoorVersion
