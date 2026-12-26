import type { LightLine } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import { isRequestedLight, requestedLight } from '../lib/lights.ts'
import LightSpec from './LightSpec.tsx'

function LightVersion({ lines }: { lines: LightLine[] }) {
  return (
    <dl className="need-version">
      {groupBySpace(lines).map((group) => (
        <div key={group.space}>
          <dt>{group.space}</dt>
          {group.lines.map((line) => (
            <dd key={line.id}>
              {isRequestedLight(line) ? `${requestedLight}：${line.purpose}` : <LightSpec light={line} />}
              {line.clientNote && <span className="muted">業主備註：{line.clientNote}</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

export default LightVersion
