import { useState } from 'react'
import type { Case, ScheduledCrew } from '../../api/types.ts'
import { crewRosterText, expiredCrewCount, hasRoster, uninsuredCrewNames } from '../../lib/crewInsurance.ts'
import { copyText } from '../../lib/share.ts'

type Props = { caseData: Pick<Case, 'name' | 'address' | 'startOn' | 'finishOn'>; assignments: ScheduledCrew[]; today: string }

function CrewRosterCopy({ caseData, assignments, today }: Props) {
  const [result, setResult] = useState<'' | 'copied' | 'failed'>('')
  if (!hasRoster(assignments, today)) {
    return null
  }
  const text = crewRosterText(caseData, assignments, today)
  const expired = expiredCrewCount(assignments, today)
  const uninsured = uninsuredCrewNames(assignments, today)
  return (
    <div className="stack">
      {uninsured.length > 0 && (
        <p className="notice notice--warning" role="status">
          {uninsured.length} 位未提供意外險：{uninsured.join('、')}
        </p>
      )}
      {expired > 0 && (
        <p className="notice notice--warning" role="status">
          {expired} 位師傅的意外險在排程期間過期，請師傅續保後更新到期日。
        </p>
      )}
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" onClick={async () => setResult((await copyText(text)) ? 'copied' : 'failed')}>
          {result === 'copied' ? '已複製名冊' : '複製施工人員名冊'}
        </button>
      </div>
      {result === 'copied' && <p className="hint">可以直接貼給管委會；名冊不含身分證字號與生日。</p>}
      {result === 'failed' && (
        <p className="hint crew-roster__text" role="status">
          {`無法自動複製，請長按選取：\n${text}`}
        </p>
      )}
    </div>
  )
}

export default CrewRosterCopy
