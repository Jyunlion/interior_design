import { Link } from 'react-router'
import type { DrawingSetSheet } from '../../api/types.ts'
import type { DocumentGroup } from '../../lib/documents.ts'
import { drawingFacts, tableOf } from '../../lib/drawingSet.ts'
import { drawingPath } from '../../lib/drawingUpdates.ts'
import { useRowMenu } from '../useRowMenu.tsx'

type Props = { caseId: number; sheet: DrawingSetSheet; groups: DocumentGroup[]; today: string; onNotThis: (groupId: number) => void }

function SettledSheet({ caseId, sheet, groups, today, onNotThis }: Props) {
  const table = tableOf(sheet, caseId)
  const { menu } = useRowMenu({
    subject: sheet.name,
    bare: true,
    actions: sheet.drawings.map(({ groupId, title }) => ({ label: `「${title}」不是${sheet.name}`, onSelect: () => onNotThis(groupId) })),
  })
  return (
    <li className="set-sheet">
      <div className="set-sheet__line">
        <div className="group__main">
          <span className="group__title">
            <span className="set-sheet__tick" aria-hidden="true">
              ✓
            </span>
            {sheet.name}
          </span>
          {sheet.drawings.map((drawing) => (
            <span key={drawing.groupId} className="set-sheet__drawing">
              <Link to={drawingPath(caseId, drawing.groupId)} state={{ fromCabinet: true }}>
                {drawing.title}
              </Link>
              <span className="muted">{drawingFacts(sheet, drawing, groups, today)}</span>
            </span>
          ))}
          {table && (
            <span className="set-sheet__drawing">
              <Link to={table.to}>{table.text}</Link>
              {sheet.state === 'listed' && <span className="muted">師傅照表做，可以不另外畫</span>}
            </span>
          )}
        </div>
        {menu}
      </div>
    </li>
  )
}

export default SettledSheet
