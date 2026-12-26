import { useEffect, useRef, useState } from 'react'
import { scheduleDraftApi } from '../../api/scheduleDraft.ts'
import type { CrewAssignment } from '../../api/types.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = { caseId: number; visits: CrewAssignment[]; justCreated: string; onRemoved: () => void }

function DraftBatches({ visits, ...props }: Props) {
  const keys = [...new Set(visits.flatMap(({ draftKey }) => draftKey ?? []))]
  return keys.map((draftKey) => <DraftBatch key={draftKey} draftKey={draftKey} count={visits.filter((visit) => visit.draftKey === draftKey).length} {...props} />)
}

function DraftBatch({ caseId, draftKey, count, justCreated, onRemoved }: Omit<Props, 'visits'> & { draftKey: string; count: number }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isNew = justCreated === draftKey
  const notice = useRef<HTMLDivElement>(null)

  useEffect(() => (isNew && notice.current ? revealWhenSettled(notice.current) : undefined), [isNew])

  async function remove() {
    await scheduleDraftApi.remove(caseId, draftKey)
    onRemoved()
  }

  async function undo() {
    setBusy(true)
    setError('')
    try {
      await remove()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (asking) {
    return <DeleteConfirm label={`初稿的 ${count} 組排程`} onDelete={remove} onCancel={() => setAsking(false)} />
  }
  return (
    <div ref={notice} className={`notice${isNew ? ' notice--done' : ''} notice--action`} role="status">
      <span>
        {isNew ? `✓ 已排進 ${count} 組` : `初稿 ${count} 組`}，師傅都還沒收到
        <ErrorText message={error} />
      </span>
      {isNew ? (
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void undo()}>
          復原
        </button>
      ) : (
        <button type="button" className="button button--quiet button--small" onClick={() => setAsking(true)}>
          整份刪除
        </button>
      )}
    </div>
  )
}

export default DraftBatches
