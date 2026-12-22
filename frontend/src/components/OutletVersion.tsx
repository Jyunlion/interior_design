import type { OutletLine } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import { requestedKind } from '../lib/outlets.ts'
import OutletSpec from './OutletSpec.tsx'

function OutletVersion({ lines }: { lines: OutletLine[] }) {
  return (
    <dl className="need-version">
      {groupBySpace(lines).map((group) => (
        <div key={group.space}>
          <dt>{group.space}</dt>
          {group.lines.map((line) => (
            <dd key={line.id}>
              {line.kind === requestedKind ? `${requestedKind}：${line.purpose}` : <OutletSpec outlet={line} />}
              {line.note && <span className="muted">備註：{line.note}</span>}
              {line.clientNote && <span className="muted">業主備註：{line.clientNote}</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

export default OutletVersion
