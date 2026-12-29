import type { ReadinessGap } from '../../api/types.ts'
import type { OpenRow } from '../../lib/openRows.ts'
import { undecidedReader } from '../../lib/undecidedRows.ts'
import { useLoaded } from '../../lib/useLoaded.ts'

const shownFirst = 4

function Rows({ rows }: { rows: OpenRow[] }) {
  return rows.map(({ title, missing }, at) => (
    <li key={at}>
      {title}
      <span className="muted">　{missing.join('、')}</span>
    </li>
  ))
}

function UndecidedRows({ caseId, gap }: { caseId: number; gap: ReadinessGap }) {
  const read = undecidedReader(gap)
  const { value: rows } = useLoaded(read && `undecided:${caseId}:${gap.kind}:${gap.undecided}`, () => (read ? read(caseId) : Promise.resolve([])))
  if (!rows || rows.length === 0) {
    return null
  }
  const rest = rows.slice(shownFirst)
  return (
    <div className="final-undecided">
      <ul aria-label="還沒定的">
        <Rows rows={rows.slice(0, shownFirst)} />
      </ul>
      {rest.length > 0 && (
        <details>
          <summary>其他 {rest.length} 項</summary>
          <ul>
            <Rows rows={rest} />
          </ul>
        </details>
      )}
    </div>
  )
}

export default UndecidedRows
