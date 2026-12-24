import type { SheetGap } from '../../lib/sheetSummaries.ts'
import '../../styles/sheets.css'

function SheetGaps({ gaps, onOpen }: { gaps: SheetGap[]; onOpen: (id: number) => void }) {
  if (gaps.length === 0) {
    return null
  }
  return (
    <ul className="group sheet-gaps" aria-label="還缺的">
      {gaps.map(({ text, ids: [first] }) => (
        <li key={text}>
          <button type="button" className="sheet-gaps__row" onClick={() => onOpen(first)}>
            <span>{text}</span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export default SheetGaps
