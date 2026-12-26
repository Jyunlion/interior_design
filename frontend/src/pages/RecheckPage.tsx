import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import CameraBar from '../components/spots/CameraBar.tsx'
import LastRecheck from '../components/walk/LastRecheck.tsx'
import StillWrong, { type Complaint } from '../components/walk/StillWrong.tsx'
import ThenAndNow from '../components/walk/ThenAndNow.tsx'
import WalkLoad from '../components/walk/WalkLoad.tsx'
import { type KeptRecord, keepRecord } from '../lib/keptRecord.ts'
import { type RecheckDraft, toRecheck } from '../lib/punchWalk.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { type OpenWalk, punchTabPath, usePunchWalk } from '../lib/usePunchWalk.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import { useGoBack } from '../lib/useSpotCase.ts'
import { errorMessage } from '../api/request.ts'

function Recheck({ of, rooms, items, drafts }: OpenWalk) {
  const navigate = useNavigate()
  const [list] = useState(() => toRecheck(items, rooms, drafts))
  const [at, setAt] = useState(0)
  const [complaining, setComplaining] = useState(false)
  const [error, setError] = useState('')
  const [undoable, setUndoable] = useState(false)
  const held = useRef<KeptRecord | null>(null)
  const { ask } = useGoBack(punchTabPath(of.id))
  const { busy, run } = useSingleRun()
  const donePath = `/cases/${of.id}/walk/rechecked`
  const item = list[at]

  function hold(record: KeptRecord | null) {
    void held.current?.finish()
    held.current = record
    setUndoable(record !== null)
  }

  useEffect(
    () => () => {
      void held.current?.finish()
    },
    [],
  )

  async function decide(passed: boolean, { note, photo, mark }: Complaint = { note: '', photo: null }): Promise<boolean> {
    let stored = false
    await run(async () => {
      setError('')
      const value: RecheckDraft = { itemId: item.id, passed, note, photoIds: [], mark: mark && { photoId: 0, ...mark }, what: `${item.location} ${item.description}`.trim() }
      const record = await keepRecord('recheck', of, value, photo ? [photo] : [])
      try {
        if (!record.onPhone) {
          await record.finish()
        }
      } catch (failure) {
        setError(`還沒存進去：${errorMessage(failure)}`)
        return
      }
      stored = true
      hold(record.onPhone ? record : null)
      setComplaining(false)
      if (at + 1 < list.length) {
        setAt(at + 1)
      } else {
        hold(null)
        leaveQuietly(() => void navigate(donePath, { replace: true }))
      }
    })
    return stored
  }

  function undo() {
    void held.current?.drop()
    held.current = null
    setUndoable(false)
    setAt(at - 1)
  }

  if (!item) {
    return <Navigate to={donePath} replace />
  }
  if (complaining) {
    return <StillWrong key={item.id} item={item} busy={busy} error={error} last={at + 1 === list.length} onSend={(complaint) => decide(false, complaint)} onBack={() => setComplaining(false)} onClose={ask} />
  }
  return (
    <main className="spot-camera recheck">
      <CameraBar title={item.location || '缺失'} place={`${at + 1}／${list.length}`} onClose={ask} onSkip={undoable ? undo : undefined} skipLabel="復原上一項" />
      <ThenAndNow key={item.id} item={item} />
      <div className="spot-camera__controls">
        <LastRecheck item={item} />
        <p className="recheck__what">
          <strong>{item.description}</strong>
          {item.fixReport && (
            <span>
              {item.fixReport.by}
              {item.fixReport.note && `：${item.fixReport.note}`}
            </span>
          )}
        </p>
        {error && (
          <p className="spot-camera__error" role="alert">
            {error}
          </p>
        )}
        <div className="spot-camera__decide recheck__decide">
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => setComplaining(true)}>
            還要改
          </button>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void decide(true)}>
            通過
          </button>
        </div>
      </div>
    </main>
  )
}

function RecheckPage() {
  const { load, walk, caseId } = usePunchWalk()
  const backTo = punchTabPath(caseId)
  if (!walk) {
    return <WalkLoad title="複驗" load={load} backTo={backTo} />
  }
  return walk.of.archivedAt ? <Navigate to={backTo} replace /> : <Recheck {...walk} />
}

export default RecheckPage
