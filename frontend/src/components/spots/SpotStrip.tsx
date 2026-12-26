import { useState } from 'react'
import { Link } from 'react-router'
import { photoSpotsApi } from '../../api/photoSpots.ts'
import type { Case, PhotoSpot } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { newestShot, photoDay, spotIdOf, spotNameOf, spotsToShoot, takenToday, waitingShots } from '../../lib/photoSpots.ts'
import type { QuickDraft } from '../../lib/quickDrafts.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { usePendingPhoto } from '../../lib/usePendingPhoto.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import '../../styles/photo-spots.css'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

const maxSpots = 30

function NewSpotTile({ shot }: { shot: QuickDraft }) {
  const url = usePendingPhoto(shot.id)
  return (
    <li>
      <div className="spot-tile">
        <span className="spot-tile__photo">{url && <img src={url} alt="" />}</span>
        <strong>{spotNameOf(shot)}</strong>
        <span className="spot-tile__day">還沒存好</span>
      </div>
    </li>
  )
}

function SpotTile({ spot, shots, today }: { spot: PhotoSpot; shots: QuickDraft[]; today: string }) {
  const waiting = newestShot(shots, spot.id)
  const pending = usePendingPhoto(waiting?.id)
  const latest = spot.photos.at(-1)
  const src = pending || (latest && thumbUrl(photoUrl(latest.id)))
  const done = takenToday(spot, shots, today)
  return (
    <li>
      <Link className="spot-tile" to={`/cases/${spot.caseId}/spots/${spot.id}`}>
        <span className="spot-tile__photo">
          {src && <img src={src} alt="" loading="lazy" />}
          {done && <span className="spot-tile__done">✓ 今天</span>}
        </span>
        <strong>{spot.name}</strong>
        <span className="spot-tile__day">{waiting ? '還沒存好' : latest ? `${photoDay(latest, today)}　${spot.photos.length} 張` : '還沒拍'}</span>
      </Link>
    </li>
  )
}

function SpotStrip({ caseData }: { caseData: Case }) {
  const [today] = useState(todayInTaipei)
  const caseId = caseData.id
  const load = useLoaded(`photo-spots:${caseId}`, () => photoSpotsApi.listOf(caseData))
  useWhenRecorded(caseId, load.reload)
  const shots = waitingShots(useUnsavedDrafts(), caseId)
  const spots = load.value ?? []
  const added = shots.filter((shot) => !spots.some((spot) => spot.id === spotIdOf(shot)))
  const left = spotsToShoot(spots, shots, today).length
  const editable = !caseData.archivedAt

  if (load.phase === 'loading' || (!editable && spots.length === 0 && load.phase === 'ready')) {
    return null
  }
  return (
    <section className="spot-strip" aria-labelledby="spot-strip-title">
      <div className="spot-strip__head">
        <h2 id="spot-strip-title">同角度拍照</h2>
        {editable && spots.length > 0 && left > 0 && (
          <Link className="button button--secondary button--small" to={`/cases/${caseId}/spots/shoot`}>
            {left === spots.length ? '拍今天的' : `拍剩下的 ${left} 個`}
          </Link>
        )}
      </div>
      {load.phase === 'failed' ? (
        <LoadRetryNotice text="照片沒載入。" onRetry={load.reload} />
      ) : spots.length + added.length === 0 ? (
        <Link className="spot-strip__first" to={`/cases/${caseId}/spots/new`}>
          <span className="spot-strip__plus" aria-hidden="true" />
          <span>
            <strong>拍第一個角度</strong>
            <span className="muted">下次疊著拍，完工就有前後對照</span>
          </span>
        </Link>
      ) : (
        <ul className="spot-strip__tiles">
          {spots.map((spot) => (
            <SpotTile key={spot.id} spot={spot} shots={shots} today={today} />
          ))}
          {added.map((shot) => (
            <NewSpotTile key={shot.id} shot={shot} />
          ))}
          {editable && spots.length + added.length < maxSpots && (
            <li>
              <Link className="spot-tile spot-tile--new" to={`/cases/${caseId}/spots/new`}>
                <span className="spot-tile__photo">
                  <span className="spot-strip__plus" aria-hidden="true" />
                </span>
                <strong>新角度</strong>
              </Link>
            </li>
          )}
        </ul>
      )}
    </section>
  )
}

export default SpotStrip
