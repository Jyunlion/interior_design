import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { acceptanceApi } from '../../api/acceptance.ts'
import { api, errorMessage } from '../../api/client.ts'
import type { AcceptanceLink, WorkLeft } from '../../api/types.ts'
import { workLeftLines, workLeftTitle } from '../../lib/acceptance.ts'
import { acceptanceMessage, type MessageCase, unfinishedAcceptanceMessage } from '../../lib/clientMessages.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/acceptance.css'

type Props = {
  of: MessageCase & { id: number }
  link: AcceptanceLink
  onLink: (link: AcceptanceLink) => void
  onShared: () => void
  onClose: () => void
}

function AcceptancePanel({ of, link, onLink, onShared, onClose }: Props) {
  const [progressOnly, setProgressOnly] = useState(false)
  const { workLeft } = link

  if (workLeft && !progressOnly) {
    return <WorkLeftNotice caseId={of.id} link={link} workLeft={workLeft} onLink={onLink} onProgressOnly={() => setProgressOnly(true)} onClose={onClose} />
  }
  return (
    <ShareActions
      reveal
      token={link.token}
      title={workLeft ? '傳改善進度，業主還不能簽' : '驗收連結'}
      message={workLeft ? unfinishedAcceptanceMessage(of) : acceptanceMessage(of)}
      onShared={onShared}
      onClose={onClose}
    />
  )
}

type NoticeProps = { caseId: number; link: AcceptanceLink; workLeft: WorkLeft; onLink: (link: AcceptanceLink) => void; onProgressOnly: () => void; onClose: () => void }

function WorkLeftNotice({ caseId, link, workLeft, onLink, onProgressOnly, onClose }: NoticeProps) {
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()

  useEffect(() => revealMessage(box.current), [])

  const declareDone = () =>
    void run(async () => {
      try {
        await api.setConstructionFinished(caseId, true)
        onLink(await acceptanceApi.link(caseId))
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  return (
    <div ref={box} className="notice notice--warning stack" role="group" aria-label="還沒做完就傳驗收連結">
      <p>
        <strong>{workLeftTitle(workLeft)}</strong>
      </p>
      <ul className="work-left">
        {workLeftLines(workLeft).map(({ what, state }) => (
          <li key={what + state}>
            <span>{what}</span>
            <span className="work-left__state">{state}</span>
          </li>
        ))}
      </ul>
      {!link.canClose && (
        <p>
          不會再進場的，先到<Link to={`/cases/${caseId}?tab=schedule`}>工地排程</Link>刪掉。
        </p>
      )}
      <ErrorText message={error} />
      <div className="work-left__actions">
        {link.canClose && (
          <button type="button" className="button button--secondary" disabled={busy} onClick={declareDone}>
            都做完了，讓業主簽
          </button>
        )}
        <button type="button" className="button button--secondary" disabled={busy} onClick={onProgressOnly}>
          先只給業主看改善進度
        </button>
        <button type="button" className="button button--quiet" onClick={onClose}>
          先不傳
        </button>
      </div>
    </div>
  )
}

export default AcceptancePanel
