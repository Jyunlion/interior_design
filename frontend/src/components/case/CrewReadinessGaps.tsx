import { useState } from 'react'
import type { Case, CrewReadiness } from '../../api/types.ts'
import { readinessGapText, startsSoon } from '../../lib/crewReadiness.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { todayInTaipei } from '../../lib/format.ts'
import MoreRows from '../MoreRows.tsx'
import ReadinessGapRow from './ReadinessGapRow.tsx'
import '../../styles/crew-readiness.css'

const shownGaps = 2

type Props = {
  caseData: Case
  readiness: CrewReadiness
  crewStatus?: string
  onChanged?: () => void
}

function CrewReadinessGaps({ caseData, readiness, crewStatus, onChanged }: Props) {
  const [open, setOpen] = useState(false)
  const { first, hidden } = foldRows(readiness.gaps, shownGaps)
  return (
    <section className={`crew-readiness notice stack${startsSoon(readiness.startsOn, todayInTaipei()) ? ' notice--warning' : ''}`} aria-label={`${readiness.trade}進場前還缺`}>
      <strong>進場前還缺 {readiness.gaps.length} 項</strong>
      <ul className="crew-readiness__gaps">
        {(open ? readiness.gaps : first).map((gap) =>
          gap.kind === 'crew' ? (
            <li key="crew" className="crew-readiness__line">
              <span className="crew-readiness__text">{crewStatus || readinessGapText(gap, readiness.startsOn, '')}</span>
            </li>
          ) : (
            <ReadinessGapRow key={`${gap.kind}-${gap.id ?? 0}`} caseData={caseData} assignmentId={readiness.assignmentId} gap={gap} startsOn={readiness.startsOn} onChanged={onChanged} />
          ),
        )}
        <MoreRows hidden={hidden} open={open} unit="項" onToggle={() => setOpen(!open)} />
      </ul>
    </section>
  )
}

export default CrewReadinessGaps
