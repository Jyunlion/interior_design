import type { Case, CrewReadiness } from '../../api/types.ts'
import { readinessGapText, startsSoon } from '../../lib/crewReadiness.ts'
import { todayInTaipei } from '../../lib/format.ts'
import ReadinessGapRow from './ReadinessGapRow.tsx'
import '../../styles/crew-readiness.css'

type Props = {
  caseData: Case
  readiness: CrewReadiness
  crewStatus?: string
  leads?: boolean
  onSendToCrew?: () => void
  onChanged?: () => void
}

function CrewReadinessGaps({ caseData, readiness, crewStatus, leads = true, onSendToCrew, onChanged }: Props) {
  return (
    <section className={`crew-readiness notice stack${startsSoon(readiness.startsOn, todayInTaipei()) ? ' notice--warning' : ''}`} aria-label={`${readiness.trade}進場前還缺`}>
      <strong>進場前還缺 {readiness.gaps.length} 項</strong>
      <ul className="crew-readiness__gaps">
        {readiness.gaps.map((gap) =>
          gap.kind === 'crew' ? (
            <li key="crew" className="crew-readiness__line">
              <span className="crew-readiness__text">{crewStatus || readinessGapText(gap, readiness.startsOn, '')}</span>
              {onSendToCrew && (
                <button type="button" className={`button ${leads ? 'button--line' : 'button--secondary'} button--small`} onClick={onSendToCrew}>
                  傳給師傅
                </button>
              )}
            </li>
          ) : (
            <ReadinessGapRow key={`${gap.kind}-${gap.id ?? 0}`} caseData={caseData} assignmentId={readiness.assignmentId} gap={gap} startsOn={readiness.startsOn} onChanged={onChanged} />
          ),
        )}
      </ul>
    </section>
  )
}

export default CrewReadinessGaps
