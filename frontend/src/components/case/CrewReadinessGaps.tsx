import { useState } from 'react'
import { drawingSetApi } from '../../api/drawingSet.ts'
import { errorMessage } from '../../api/request.ts'
import type { Case, CrewReadiness } from '../../api/types.ts'
import { startsSoon } from '../../lib/crewReadiness.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { todayInTaipei } from '../../lib/format.ts'
import PhoneConfirm from '../phone/PhoneConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import MoreRows from '../MoreRows.tsx'
import UndoNotice from '../UndoNotice.tsx'
import ReadinessGapRow from './ReadinessGapRow.tsx'
import '../../styles/crew-readiness.css'
import { readinessGapText } from '../../lib/readinessGaps.ts'

const shownGaps = 2

type Props = {
  caseData: Case
  readiness?: CrewReadiness
  crewStatus?: string
  others?: boolean
  phoneConfirm?: { visitId: number; who: string; onChanged: () => void }
  onChanged?: () => void
}

function CrewReadinessGaps({ caseData, readiness, crewStatus, others, phoneConfirm, onChanged }: Props) {
  const [turnedOff, setTurnedOff] = useState(0)
  const [undone, setUndone] = useState(true)
  const [error, setError] = useState('')

  async function remind(off: boolean) {
    await drawingSetApi.remind(caseData.id, { off })
    setUndone(!off)
    setTurnedOff((count) => count + Number(off))
    setError('')
    onChanged?.()
  }

  return (
    <>
      <UndoNotice removal={{ removedLabel: undone ? '' : '缺的圖', removals: turnedOff, done: '這案不再提醒', undo: () => void remind(false).catch((failure: unknown) => setError(errorMessage(failure))) }} />
      <ErrorText message={error} />
      {readiness && <GapList caseData={caseData} readiness={readiness} crewStatus={crewStatus} others={others} phoneConfirm={phoneConfirm} onChanged={onChanged} onRemindersOff={() => remind(true)} />}
    </>
  )
}

type GapListProps = Props & { readiness: CrewReadiness; onRemindersOff: () => Promise<unknown> }

function GapList({ caseData, readiness, crewStatus, others = false, phoneConfirm, onChanged, onRemindersOff }: GapListProps) {
  const [open, setOpen] = useState(false)
  const gaps = phoneConfirm ? [...readiness.gaps].sort((a, b) => Number(b.kind === 'crew') - Number(a.kind === 'crew')) : readiness.gaps
  const { first, hidden } = foldRows(gaps, shownGaps)
  return (
    <section className={`crew-readiness notice stack${startsSoon(readiness.startsOn, todayInTaipei()) ? ' notice--warning' : ''}`} aria-label={`${readiness.trade}進場前還缺`}>
      <strong>進場前{others ? '另' : '還'}缺 {readiness.gaps.length} 項</strong>
      <ul className="crew-readiness__gaps">
        {(open ? gaps : first).map((gap) =>
          gap.kind === 'crew' ? (
            <li key="crew" className="crew-readiness__line">
              {phoneConfirm ? (
                <PhoneConfirm {...phoneConfirm} byPhone={false}>
                  <p>{crewStatus || readinessGapText(gap, readiness.startsOn, '')}</p>
                </PhoneConfirm>
              ) : (
                <span className="crew-readiness__text">{crewStatus || readinessGapText(gap, readiness.startsOn, '')}</span>
              )}
            </li>
          ) : (
            <ReadinessGapRow key={`${gap.kind}-${gap.id ?? 0}`} caseData={caseData} assignmentId={readiness.assignmentId} gap={gap} startsOn={readiness.startsOn} onChanged={onChanged} onRemindersOff={onRemindersOff} />
          ),
        )}
        <MoreRows hidden={hidden} open={open} unit="項" onToggle={() => setOpen(!open)} />
      </ul>
    </section>
  )
}

export default CrewReadinessGaps
