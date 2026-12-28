import { Link } from 'react-router'
import type { CrewDoneChange, ListWaiting } from '../../api/types.ts'
import { doneChangeLines, doneChangeTitle } from '../../lib/crewChanges.ts'
import { ListChanges } from '../ClientListStatus.tsx'
import '../../styles/needs.css'
import type { ListKind } from '../../lib/casePlaces.ts'
import { listPath } from '../../lib/casePlaces.ts'

type WaitingProps = { caseId: number; kind: ListKind; name: string; waiting?: ListWaiting }

const waitingText: Record<ListWaiting, (name: string) => string> = {
  send: (name) => `${name}的修改還沒傳給業主，先請業主確認，再請師傅回來。`,
  revise: (name) => `業主請你修改${name}，改好讓業主確認後，再請師傅回來。`,
  confirm: (name) => `業主還沒確認${name}，確認後再請師傅回來。`,
}

function WaitingLine({ caseId, kind, name, waiting }: WaitingProps) {
  if (!waiting) {
    return null
  }
  return (
    <p>
      {waitingText[waiting](name)} <Link to={listPath(kind, caseId)}>看{name}</Link>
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
      <WaitingLine caseId={caseId} kind="lights" name="燈具表" waiting={change.lightsWaiting} />
      <WaitingLine caseId={caseId} kind="doors" name="室內門表" waiting={change.doorsWaiting} />
      <WaitingLine caseId={caseId} kind="aircons" name="冷氣配置表" waiting={change.airconsWaiting} />
      <WaitingLine caseId={caseId} kind="cabinets" name="櫃體表" waiting={change.cabinetsWaiting} />
    </div>
  )
}

export default CrewDoneChangeNotice
