import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { acceptanceApi } from '../../api/acceptance.ts'
import { leftoverVisitsApi } from '../../api/leftoverVisits.ts'
import type { AcceptanceLink, WorkLeft } from '../../api/types.ts'
import { workLeftLines, workLeftTitle } from '../../lib/acceptance.ts'
import { acceptanceMessage, unfinishedAcceptanceMessage } from '../../lib/clientMessages.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import ShareActions from '../ShareActions.tsx'
import CalledOffVisits from './CalledOffVisits.tsx'
import LeftoverPicker from './LeftoverPicker.tsx'
import '../../styles/acceptance.css'
import { casesApi } from '../../api/cases.ts'
import { errorMessage } from '../../api/request.ts'
import type { MessageCase } from '../../lib/myWords.ts'

type Props = {
  of: MessageCase & { id: number }
  link: AcceptanceLink
  onLink: (link: AcceptanceLink) => void
  onShared: () => void
  onClose: () => void
  onChanged?: () => void
}

function AcceptancePanel({ of, link, onLink, onShared, onClose, onChanged }: Props) {
  const [progressOnly, setProgressOnly] = useState(false)
  const [calledOff, setCalledOff] = useState<number[]>([])
  const { workLeft } = link
  const leftovers = useLoaded(link.canClose && calledOff.length === 0 ? null : `leftover-visits:${of.id}`, () => leftoverVisitsApi.list(of.id))
  const cancelled = (leftovers.value?.calledOff ?? []).filter(({ id }) => calledOff.includes(id))

  async function refreshLink() {
    onLink(await acceptanceApi.link(of.id))
    onChanged?.()
  }

  async function callOff(visitIds: number[]) {
    leftovers.set(await leftoverVisitsApi.callOff(of.id, visitIds))
    setCalledOff((before) => [...before, ...visitIds])
    await refreshLink()
  }

  const coming = link.canClose || workLeft?.notStarted ? [] : (leftovers.value?.coming ?? [])

  return (
    <>
      {calledOff.length > 0 && <CalledOffVisits caseId={of.id} visits={cancelled} onChanged={leftovers.set} onBroughtBack={() => void refreshLink()} />}
      {workLeft && !progressOnly ? (
        <WorkLeftNotice
          caseId={of.id}
          link={link}
          workLeft={workLeft}
          onLink={onLink}
          onProgressOnly={() => setProgressOnly(true)}
          onClose={onClose}
          leftoverPicker={coming.length > 0 && <LeftoverPicker visits={coming} onCallOff={callOff} />}
        >
          {leftovers.phase === 'failed' && <LoadRetryNotice text="還沒進場的師傅沒載入。" onRetry={leftovers.reload} />}
        </WorkLeftNotice>
      ) : (
        <ShareActions
          reveal
          token={link.token}
          title={workLeft ? '傳改善進度，業主還不能簽' : '驗收連結'}
          message={workLeft ? unfinishedAcceptanceMessage(of) : acceptanceMessage(of)}
          onShared={onShared}
          onClose={onClose}
        />
      )}
    </>
  )
}

type NoticeProps = { caseId: number; link: AcceptanceLink; workLeft: WorkLeft; onLink: (link: AcceptanceLink) => void; onProgressOnly: () => void; onClose: () => void; leftoverPicker: ReactNode; children: ReactNode }

function WorkLeftNotice({ caseId, link, workLeft, onLink, onProgressOnly, onClose, leftoverPicker, children }: NoticeProps) {
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const waitsOnCrews = !link.canClose && Boolean(workLeft.visits?.length || workLeft.trades?.length)

  useEffect(() => revealMessage(box.current), [])

  const declareDone = () =>
    void run(async () => {
      try {
        await casesApi.setConstructionFinished(caseId, true)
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
      {children}
      <ErrorText message={error} />
      <div className="work-left__actions">
        {waitsOnCrews && (
          <Link className="button button--primary" to={`/cases/${caseId}?tab=schedule`}>
            看工地排程
          </Link>
        )}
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
      {leftoverPicker}
    </div>
  )
}

export default AcceptancePanel
