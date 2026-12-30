import { useState } from 'react'
import type { Case, ScheduledCrew } from '../../api/types.ts'
import { crewRosterText, hasRoster, uninsuredCrewNames } from '../../lib/crewInsurance.ts'
import { copyText } from '../../lib/share.ts'

type Props = { caseData: Pick<Case, 'name' | 'address' | 'startOn' | 'finishOn'>; assignments: ScheduledCrew[]; today: string }

function CrewRosterCopy({ caseData, assignments, today }: Props) {
  const [result, setResult] = useState<'' | 'copied' | 'failed'>('')
  if (!hasRoster(assignments, today)) {
    return null
  }
  const text = crewRosterText(caseData, assignments, today)
  const uninsured = uninsuredCrewNames(assignments, today)
  return (
    <div className="stack">
      {uninsured.length === 1 && <p className="muted">1 位未提供意外險：{uninsured[0]}</p>}
      {uninsured.length > 1 && (
        <details className="uninsured">
          <summary>{uninsured.length} 位未提供意外險</summary>
          <p>{uninsured.join('、')}</p>
        </details>
      )}
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" onClick={async () => setResult((await copyText(text)) ? 'copied' : 'failed')}>
          {result === 'copied' ? '已複製名冊' : '複製施工人員名冊'}
        </button>
      </div>
      {result === 'copied' && <p className="hint">名冊不含身分證字號與生日。</p>}
      {result === 'failed' && (
        <p className="hint crew-roster__text" role="status">
          {`無法自動複製，請長按選取：\n${text}`}
        </p>
      )}
    </div>
  )
}

export default CrewRosterCopy
