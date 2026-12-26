import { useState } from 'react'
import { Link } from 'react-router'
import { photoSpotsApi } from '../../api/photoSpots.ts'
import type { PhotoSpot, SpotPair } from '../../api/types.ts'
import { pairStateOf } from '../../lib/photoSpots.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { punchApi } from '../../api/punch.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { spot: PhotoSpot; editable: boolean; onPaired: (spot: PhotoSpot) => void }

async function putBackPair(caseId: number, pairId: number, earlier: SpotPair | null): Promise<void> {
  if (!earlier) {
    await punchApi.deleteBeforeAfter(pairId)
    return
  }
  const { pairs } = await casePageApi.listBeforeAfter(caseId)
  const space = pairs.find(({ id }) => id === pairId)?.space
  if (space) {
    await punchApi.updateBeforeAfter(pairId, { space, beforePhotoId: earlier.beforePhotoId, afterPhotoId: earlier.afterPhotoId })
  }
}

function SpotPairing({ spot, editable, onPaired }: Props) {
  const [undoable, setUndoable] = useState<{ earlier: SpotPair | null } | null>(null)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const state = pairStateOf(spot)

  const attempt = (work: () => Promise<void>) =>
    run(async () => {
      try {
        await work()
        setError('')
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  const pair = () =>
    attempt(async () => {
      const earlier = spot.pair
      onPaired(await photoSpotsApi.pair(spot.id))
      setUndoable({ earlier })
    })

  const undo = () =>
    attempt(async () => {
      if (spot.pair && undoable) {
        await putBackPair(spot.caseId, spot.pair.id, undoable.earlier)
        onPaired({ ...spot, pair: undoable.earlier })
        setUndoable(null)
      }
    })

  return (
    <div className="spot-pairing stack">
      {state === 'same' ? (
        <div className="notice notice--action" role="status">
          <span>
            ✓ 在<Link to={`/cases/${spot.caseId}?tab=punch`}>前後對照</Link>，業主看得到
          </span>
          {undoable && (
            <button type="button" className="button button--quiet button--small" aria-label="復原前後對照" disabled={busy} onClick={() => void undo()}>
              復原
            </button>
          )}
        </div>
      ) : (
        editable && (
          <>
            <button type="button" className="button button--secondary button--block" disabled={busy} aria-busy={busy} onClick={() => void pair()}>
              {state === 'older' ? '前後對照換成這兩張' : '放進前後對照'}
            </button>
            <p className="hint">業主的進度頁會看到這兩張。</p>
          </>
        )
      )}
      <ErrorText message={error} reveal />
    </div>
  )
}

export default SpotPairing
