import type { ReactNode } from 'react'
import { groupBySpace } from '../lib/clientList.ts'

type Line = { id: number; space: string; clientNote: string }

function ListVersion<L extends Line>({ lines, show }: { lines: L[]; show: (line: L) => ReactNode }) {
  return (
    <dl className="need-version">
      {groupBySpace(lines).map((group) => (
        <div key={group.space}>
          <dt>{group.space}</dt>
          {group.lines.map((line) => (
            <dd key={line.id}>
              {show(line)}
              {line.clientNote && <span className="muted">業主備註：{line.clientNote}</span>}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  )
}

export default ListVersion
