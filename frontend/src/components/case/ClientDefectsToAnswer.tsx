import { useState } from 'react'
import type { DefectAcceptInput, DefectReport, PunchItem } from '../../api/types.ts'
import { answerFor, type DefectEdit } from '../../lib/defectAnswers.ts'
import { useDefectChoices } from '../../lib/defectChoices.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ClientDefectRow from './ClientDefectRow.tsx'

type Props = {
  caseId: number
  reports: DefectReport[]
  items: PunchItem[]
  onAccept: (answers: DefectAcceptInput[]) => Promise<void>
  onDecline: (id: number, reply: string) => Promise<boolean>
}

function ClientDefectsToAnswer({ caseId, reports, items, onAccept, onDecline }: Props) {
  const [edits, setEdits] = useState<Record<number, DefectEdit>>({})
  const choices = useDefectChoices(caseId)
  const single = useSingleRun()
  const answers = reports.map((report) => answerFor(report, edits[report.id], items, choices.trades))
  const accept = (chosen: DefectAcceptInput[]) => void single.run(() => onAccept(chosen))
  const incomplete = answers.some(({ description }) => description.trim() === '')

  return (
    <section className="stack" aria-labelledby="client-defects-title">
      <h2 id="client-defects-title" className="section-title">
        <span>
          業主圈的 <span className="muted">{reports.length} 處等你回覆</span>
        </span>
        {reports.length > 1 && (
          <button type="button" className="button button--primary button--small" disabled={single.busy || !choices.ready || incomplete} onClick={() => accept(answers)}>
            {reports.length} 處都收
          </button>
        )}
      </h2>
      <ul className="group">
        {reports.map((report, index) => (
          <ClientDefectRow
            key={report.id}
            report={report}
            answer={answers[index]}
            choices={choices}
            busy={single.busy}
            onEdit={(patch) => setEdits((current) => ({ ...current, [report.id]: { ...current[report.id], ...patch } }))}
            onAccept={() => accept([answers[index]])}
            onDecline={(reply) => onDecline(report.id, reply)}
          />
        ))}
      </ul>
    </section>
  )
}

export default ClientDefectsToAnswer
