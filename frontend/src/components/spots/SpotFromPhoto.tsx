import { type CSSProperties, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { type CaseSpots, photoSpotsApi } from '../../api/photoSpots.ts'
import type { PhotoSpot } from '../../api/types.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { usePhotoRatio } from '../../lib/usePhotoRatio.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import { useGoBack } from '../../lib/useSpotCase.ts'
import CameraBar from './CameraBar.tsx'
import SpotNameField from './SpotNameField.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = CaseSpots & { photoId: number; backTo: string }

function SpotFromPhoto({ of, spots, photoId, backTo }: Props) {
  const navigate = useNavigate()
  const { ask } = useGoBack(backTo)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const stored = useRef<PhotoSpot | null>(null)
  const element = useRef<HTMLElement>(null)
  const url = photoUrl(photoId)
  const ratio = usePhotoRatio(thumbUrl(url))

  async function store(request: () => Promise<PhotoSpot>): Promise<boolean> {
    stored.current = null
    await run(async () => {
      try {
        stored.current = await request()
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
    return stored.current !== null
  }

  async function storeAndShow(storing: Promise<boolean>) {
    if (await storing) {
      leaveQuietly(() => void navigate(`/cases/${of.id}/spots/${stored.current?.id}`, { replace: true }))
    }
  }

  const create = useUnsavedEdit({
    dirty: name.trim() !== '' && !busy,
    what: '新角度',
    save: () => store(() => photoSpotsApi.create(of.id, { name: name.trim(), photoId })),
    element,
    notSent: true,
  })

  return (
    <main ref={element} className="spot-camera spot-camera--naming">
      <CameraBar title="這是哪裡？" onClose={ask} />
      <div className="spot-camera__stage">
        <div className="spot-camera__frame" style={{ '--ratio': ratio } as CSSProperties}>
          <img src={screenUrl(url)} alt="選好的照片" />
        </div>
      </div>
      <div className="spot-camera__controls">
        {spots.length > 0 && (
          <div className="field">
            <span>加進已有的角度</span>
            <div className="spot-camera__existing" role="group" aria-label="加進已有的角度">
              {spots.map((spot) => (
                <button key={spot.id} type="button" className="chip-link" disabled={busy} onClick={() => void storeAndShow(store(() => photoSpotsApi.addPhoto(spot.id, photoId)))}>
                  {spot.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <SpotNameField caseId={of.id} used={spots.map((spot) => spot.name)} value={name} onChange={setName} />
        {error && (
          <p className="spot-camera__error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="button button--primary button--block" disabled={busy || name.trim() === ''} aria-busy={busy} onClick={() => void storeAndShow(create())}>
          {busy ? '儲存中…' : '存成角度'}
        </button>
      </div>
    </main>
  )
}

export default SpotFromPhoto
