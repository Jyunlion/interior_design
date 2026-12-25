import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import type { CaseSpots } from '../api/photoSpots.ts'
import CameraView from '../components/spots/CameraView.tsx'
import ShotReview from '../components/spots/ShotReview.tsx'
import SpotFromPhoto from '../components/spots/SpotFromPhoto.tsx'
import SpotLoad from '../components/spots/SpotLoad.tsx'
import SpotNameField from '../components/spots/SpotNameField.tsx'
import { freeName, spotNameOf, waitingShots } from '../lib/photoSpots.ts'
import { listQuickDrafts } from '../lib/quickDrafts.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { useCamera } from '../lib/useCamera.ts'
import { usePhotoRatio } from '../lib/usePhotoRatio.ts'
import { useShot } from '../lib/useShot.ts'
import { siteTabPath, useGoBack, useSpotCase } from '../lib/useSpotCase.ts'

function FirstShot({ of, spots, space, backTo }: CaseSpots & { space: string; backTo: string }) {
  const camera = useCamera()
  const [used] = useState(() => [...spots.map((spot) => spot.name), ...waitingShots(listQuickDrafts(), of.id).map(spotNameOf)])
  const [name, setName] = useState(() => (space ? freeName(space, used) : ''))
  const { ask, leave } = useGoBack(backTo)
  const { shot, url, busy, error, take, discard, keep } = useShot(of)
  const ratio = usePhotoRatio(url || undefined)

  async function save(): Promise<boolean> {
    return name.trim() !== '' && keep({ id: 0, name: name.trim() })
  }

  if (!shot) {
    return <CameraView camera={camera} title="新角度" references={[]} ratio={null} onShot={take} onClose={ask} />
  }
  return (
    <ShotReview title="這是哪裡？" shot={url} ratio={ratio} error={error} busy={busy} save={save} onKept={leave} canKeep={name.trim() !== ''} keepLabel="存成角度" onRetake={discard} onClose={ask}>
      <SpotNameField caseId={of.id} used={used} value={name} onChange={setName} />
    </ShotReview>
  )
}

function NewSpotPage() {
  const load = useSpotCase()
  const [search] = useSearchParams()
  const photoId = Number(search.get('photo')) || null
  const backTo = spaceBackPath(search, load.caseId) ?? siteTabPath(load.caseId)
  if (!load.value) {
    return <SpotLoad load={load} backTo={backTo} />
  }
  const existing = load.value.spots.find((spot) => spot.photos.some((photo) => photo.id === photoId))
  if (existing) {
    return <Navigate to={`/cases/${load.caseId}/spots/${existing.id}`} replace />
  }
  return photoId === null ? <FirstShot {...load.value} space={search.get('space') ?? ''} backTo={backTo} /> : <SpotFromPhoto {...load.value} photoId={photoId} backTo={backTo} />
}

export default NewSpotPage
