import type { CabinetLine } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import CabinetSpec from './CabinetSpec.tsx'

function CabinetVersion({ lines }: { lines: CabinetLine[] }) {
  return (
    <dl className="need-version">
      {groupBySpace(lines).map((group) => (
        <div key={group.space}>
          <dt>{group.space}</dt>
          {group.lines.map((line) => (
            <dd key={line.id}>
              <CabinetSpec cabinet={line} />
              {line.note && <span className="muted">備註：{line.note}</span>}
              {line.clientNote && <span className="muted">業主備註：{line.clientNote}</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

export default CabinetVersion
