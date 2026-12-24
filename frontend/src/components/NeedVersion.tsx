import type { NeedLine } from '../api/types.ts'
import { groupBySpace } from '../lib/clientList.ts'
import { skippedLabel } from '../lib/needs.ts'
import NeedPriorityBadge from './NeedPriorityBadge.tsx'

function NeedVersion({ lines }: { lines: NeedLine[] }) {
  return (
    <dl className="need-version">
      {groupBySpace(lines).map((group) => (
        <div key={group.space}>
          <dt>{group.space}</dt>
          {group.lines.map((line) => (
            <dd key={line.id}>
              {line.text} <NeedPriorityBadge need={line} />
              {line.note && <span className="muted">業主備註：{line.note}</span>}
              {line.skipReason && <span className="muted">{skippedLabel(line)}：{line.skipReason}</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

export default NeedVersion
