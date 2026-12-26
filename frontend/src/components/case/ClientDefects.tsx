import { useState } from 'react'
import { defectReportsApi } from '../../api/defectReports.ts'
import type { DefectReport, PunchItem } from '../../api/types.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import ClientDefectsToAnswer from './ClientDefectsToAnswer.tsx'
import TellDefectAnswers, { type ToldCase } from './TellDefectAnswers.tsx'
import '../../styles/defect-reports.css'
import { errorMessage } from '../../api/request.ts'

type Props = { of: ToldCase; items: PunchItem[]; onChanged: () => void }

function ClientDefects({ of, items, onChanged }: Props) {
  const caseId = of.id
  const [reports, setReports] = useState<DefectReport[]>([])
  const [error, setError] = useState('')
  const [accepted, setAccepted] = useState(0)
  const taken = items.filter(({ fromClient }) => fromClient).length
  const { load } = useFreshLoad(`${caseId}:${taken}`, () => defectReportsApi.list(caseId), setReports, (failure) => setError(errorMessage(failure)))
  const waiting = reports.filter(({ status }) => status === 'open')
  const untold = reports.filter((report) => report.untold)
  const declined = reports.filter(({ status }) => status === 'declined')

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action()
      void load()
      setError('')
      onChanged()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  return (
    <>
      <ErrorText message={error} reveal />
      {accepted > 0 && (
        <p className="saved-line" role="status">
          ✓ 已收進缺失 {accepted} 項
        </p>
      )}
      {waiting.length > 0 && (
        <ClientDefectsToAnswer
          caseId={caseId}
          reports={waiting}
          items={items}
          onAccept={async (answers) => {
            const done = await run(() => defectReportsApi.accept(caseId, answers))
            setAccepted((count) => (done ? answers.length : count))
          }}
          onDecline={(id, reply) => run(() => defectReportsApi.decline(id, reply))}
        />
      )}
      <TellDefectAnswers of={of} answered={untold} waiting={waiting.length} onTold={() => run(() => defectReportsApi.told(caseId, untold.map(({ id }) => id)))} />
      {declined.length > 0 && (
        <details className="fold-list">
          <summary>業主圈的，沒收 {declined.length} 處</summary>
          <ul className="group">
            {declined.map((report) => (
              <li key={report.id} className="group__item">
                <strong className="group__title">{[report.location, report.description].filter(Boolean).join('：')}</strong>
                <span className="muted">回覆業主：{report.reply}</span>
                <button type="button" className="button button--quiet button--small" aria-label={`改回待回覆：${report.description}`} onClick={() => void run(() => defectReportsApi.reopen(report.id))}>
                  改回待回覆
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

export default ClientDefects
