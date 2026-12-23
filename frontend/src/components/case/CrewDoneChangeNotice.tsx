import { Link } from 'react-router'
import type { CrewDoneChange } from '../../api/types.ts'
import { type ListKind, listPath } from '../../lib/clientList.ts'
import { doneChangeLines, doneChangeTitle } from '../../lib/crewChanges.ts'
import { ListChanges } from '../ClientListStatus.tsx'
import '../../styles/needs.css'

type WaitingProps = { caseId: number; kind: ListKind; name: string; waiting?: 'send' | 'confirm' }

function WaitingLine({ caseId, kind, name, waiting }: WaitingProps) {
  if (!waiting) {
    return null
  }
  return (
    <p>
      {waiting === 'send' ? `${name}的修改還沒傳給業主，先請業主確認，再請師傅回來。` : `業主還沒確認${name}，確認後再請師傅回來。`} <Link to={listPath(kind, caseId)}>看{name}</Link>
    </p>
  )
}

function CrewDoneChangeNotice({ caseId, change }: { caseId: number; change: CrewDoneChange }) {
  return (
    <div className="notice notice--warning stack" role="group" aria-label="師傅還沒看到的修改">
      <strong>{doneChangeTitle(change)}</strong>
      <ListChanges changes={doneChangeLines(change)} />
      {change.outlets && <p>封牆前補做最省事，封起來就要敲牆。</p>}
      <WaitingLine caseId={caseId} kind="outlets" name="開關插座表" waiting={change.outletsWaiting} />
      <WaitingLine caseId={caseId} kind="cabinets" name="櫃體表" waiting={change.cabinetsWaiting} />
    </div>
  )
}

export default CrewDoneChangeNotice
