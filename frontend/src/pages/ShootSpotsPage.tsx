import { useState } from 'react'
import { Navigate } from 'react-router'
import type { SpotCase } from '../api/photoSpots.ts'
import type { PhotoSpot } from '../api/types.ts'
import CameraView from '../components/spots/CameraView.tsx'
import ShotReview from '../components/spots/ShotReview.tsx'
import SpotLoad from '../components/spots/SpotLoad.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { spotsToShoot, waitingShots } from '../lib/photoSpots.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import { listQuickDrafts } from '../lib/quickDrafts.ts'
import { referencesOf } from '../lib/spotReferences.ts'
import { useCamera } from '../lib/useCamera.ts'
import { usePhotoRatio } from '../lib/usePhotoRatio.ts'
import { usePreloadedPhotos } from '../lib/usePreloadedPhotos.ts'
import { useShot } from '../lib/useShot.ts'
import { siteTabPath, useGoBack, useSpotCase } from '../lib/useSpotCase.ts'
import { thumbUrl } from '../api/fileUrls.ts'

type RoundProps = { target: SpotCase; spots: PhotoSpot[]; backTo: string }

function ShootRound({ target, spots, backTo }: RoundProps) {
  const [today] = useState(todayInTaipei)
  const camera = useCamera()
  const [at, setAt] = useState(0)
  const { ask, leave } = useGoBack(backTo)
  const spot = spots[at]
  const references = referencesOf(spot, today)
  const first = references.at(-1)
  const { shot, url, busy, error, take, discard, keep } = useShot(target)
  const ratio = usePhotoRatio(first && thumbUrl(first.url))
  usePreloadedPhotos(spots.flatMap((each) => referencesOf(each, today).map((reference) => screenUrl(reference.url))))
  const place = spots.length > 1 ? `${at + 1}／${spots.length}` : undefined

  function next() {
    if (at + 1 < spots.length) {
      setAt(at + 1)
      discard()
    } else {
      leave()
    }
  }

  if (shot) {
    return <ShotReview title={spot.name} place={place} shot={url} reference={references[0]} ratio={ratio} error={error} busy={busy} save={() => keep(spot)} onKept={next} keepLabel={at + 1 < spots.length ? '留下，拍下一個' : '留下'} onRetake={discard} onClose={ask} />
  }
  return (
    <CameraView key={spot.id} camera={camera} title={spot.name} place={place} references={references} ratio={first ? ratio : null} onShot={take} onSkip={spots.length > 1 ? next : undefined} onClose={ask} />
  )
}

function ShootSpotsPage() {
  const load = useSpotCase()
  const { value, caseId, spotId } = load
  const [round, setRound] = useState<RoundProps | null>(null)
  const backTo = siteTabPath(caseId)

  if (value && !round) {
    const chosen = spotId === null ? spotsToShoot(value.spots, waitingShots(listQuickDrafts(), caseId), todayInTaipei()) : value.spots.filter(({ id }) => id === spotId)
    setRound({ target: value.of, spots: value.of.archivedAt ? [] : chosen, backTo: spotId === null ? backTo : `/cases/${caseId}/spots/${spotId}` })
  }
  if (!round) {
    return <SpotLoad load={load} backTo={backTo} />
  }
  return round.spots.length > 0 ? <ShootRound {...round} /> : <Navigate to={backTo} replace />
}

export default ShootSpotsPage
