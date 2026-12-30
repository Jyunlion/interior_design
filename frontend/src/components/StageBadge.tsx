import type { Case } from '../api/types.ts'
import { caseStageMark, caseStageText, type CaseStageMark } from '../lib/attention.ts'
import '../styles/stage-badge.css'

const marks: Record<CaseStageMark, string> = {
  designing: 'M3 2.5 13.5 13H3z',
  quoting: 'M3.8 2h8.4v12H3.8zM6.4 5.6h3.2M6.4 8.6h3.2',
  waiting: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 4.8V8l2.2 1.6',
  building: 'M2.6 11V9.4a5.4 5.4 0 0 1 10.8 0V11zM1.2 13.2h13.6M8 4.2v3',
  done: 'm3 8.6 3.4 3.4L13 4.6',
}

function StageBadge({ of }: { of: Case }) {
  const mark = caseStageMark(of)
  return (
    <span className={`stage-badge stage-badge--${mark}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={marks[mark]} />
      </svg>
      {caseStageText(of)}
    </span>
  )
}

export default StageBadge
