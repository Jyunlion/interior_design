import { Link } from 'react-router'
import type { CrewDoneChange } from '../../api/types.ts'
import { listPath } from '../../lib/clientList.ts'
import { doneChangeLines, doneChangeTitle } from '../../lib/crewChanges.ts'
import { ListChanges } from '../ClientListStatus.tsx'
import '../../styles/needs.css'

const waitingTexts = {
  send: '開關插座表的修改還沒傳給業主，先請業主確認，再請師傅回來。',
  confirm: '業主還沒確認開關插座表，確認後再請師傅回來。',
}

function CrewDoneChangeNotice({ caseId, change }: { caseId: number; change: CrewDoneChange }) {
  return (
    <div className="notice notice--warning stack" role="group" aria-label="完工後的修改">
      <strong>{doneChangeTitle(change)}</strong>
      <ListChanges changes={doneChangeLines(change)} />
      {change.outlets && <p>封牆前補做最省事，封起來就要敲牆。</p>}
      {change.outletsWaiting && (
        <p>
          {waitingTexts[change.outletsWaiting]} <Link to={listPath('outlets', caseId)}>看開關插座表</Link>
        </p>
      )}
    </div>
  )
}

export default CrewDoneChangeNotice
