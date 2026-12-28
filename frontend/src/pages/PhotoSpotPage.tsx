import { type CSSProperties, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { photoSpotsApi, type SpotCase } from '../api/photoSpots.ts'
import type { PhotoSpot } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import BeforeAfterCompare from '../components/BeforeAfterCompare.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoViewer from '../components/present/PhotoViewer.tsx'
import SpotLoad from '../components/spots/SpotLoad.tsx'
import SpotPairing from '../components/spots/SpotPairing.tsx'
import SpotProcess from '../components/spots/SpotProcess.tsx'
import SpotRename from '../components/spots/SpotRename.tsx'
import UndoNotice from '../components/UndoNotice.tsx'
import { useRowMenu } from '../components/useRowMenu.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { nearestPlace, photoDay, spotIdOf, waitingShots } from '../lib/photoSpots.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import { viewerPhoto } from '../lib/viewerPhoto.ts'
import { usePhotoRatio } from '../lib/usePhotoRatio.ts'
import { usePhotoViewing } from '../lib/usePhotoViewing.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import { siteTabPath, useSpotCase } from '../lib/useSpotCase.ts'
import { useUnsavedDrafts } from '../lib/useUnsavedDrafts.ts'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'

type ViewProps = { of: SpotCase; spots: PhotoSpot[]; spot: PhotoSpot; backTo: string; onChange: (spot: PhotoSpot) => void; onRemoved: () => void }

type View = 'process' | 'compare'

const views: { view: View; label: string }[] = [
  { view: 'process', label: '過程' },
  { view: 'compare', label: '前後' },
]

function SpotView({ of, spots, spot, backTo, onChange, onRemoved }: ViewProps) {
  const [today] = useState(todayInTaipei)
  const [view, setView] = useState<View>('process')
  const [moved, setMoved] = useState<number | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [removed, setRemoved] = useState<{ photoId: number; label: string } | null>(null)
  const [removals, setRemovals] = useState(0)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const viewing = usePhotoViewing()
  const waiting = waitingShots(useUnsavedDrafts(), of.id).filter((shot) => spotIdOf(shot) === spot.id)
  const { photos, name } = spot
  const editable = !of.archivedAt
  const first = photos[0]
  const last = photos.at(-1)
  const at = Math.min(moved ?? photos.length - 1, photos.length - 1)
  const shown = photos[nearestPlace(at, photos.length)]
  const ratio = usePhotoRatio(first && thumbUrl(photoUrl(first.id)))
  const comparing = view === 'compare' && photos.length > 1
  const viewed = photos.findIndex((photo) => photo.id === viewing.viewed)
  const { menu, confirm } = useRowMenu({
    subject: name,
    bare: true,
    actions: [{ label: '改名稱', onSelect: () => setRenaming(true) }],
    remove: { label: `「${name}」這個角度`, consequence: '已放進前後對照的照片會留著。', onDelete: () => photoSpotsApi.remove(spot.id).then(onRemoved) },
  })

  async function change(request: () => Promise<PhotoSpot>): Promise<boolean> {
    let done = false
    await run(async () => {
      try {
        onChange(await request())
        setError('')
        done = true
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
    return done
  }

  async function removeShown() {
    const label = `${photoDay(shown, today)}的照片`
    if (await change(() => photoSpotsApi.removePhoto(spot.id, shown.id))) {
      setRemoved({ photoId: shown.id, label })
      setRemovals((count) => count + 1)
    }
  }

  async function putBack() {
    if (removed && (await change(() => photoSpotsApi.addPhoto(spot.id, removed.photoId)))) {
      setRemoved(null)
    }
  }

  return (
    <main className={`page page--wide spot-page${editable ? ' page--with-bar' : ''}`} style={{ '--ratio': ratio } as CSSProperties}>
      <PageHeader title={name} backTo={backTo} actions={editable && menu} />
      {confirm}
      {renaming && (
        <SpotRename caseId={of.id}
          used={spots.filter(({ id }) => id !== spot.id).map((other) => other.name)}
          name={name}
          onSave={async (next) => {
            const saved = await change(() => photoSpotsApi.rename(spot.id, next))
            if (saved) {
              setRenaming(false)
            }
            return saved
          }}
          onCancel={() => setRenaming(false)}
        />
      )}
      {photos.length > 1 && (
        <div className="segmented" role="group" aria-label="看法">
          {views.map(({ view: choice, label }) => (
            <button key={choice} type="button" className={`segmented__option${choice === view ? ' segmented__option--active' : ''}`} aria-pressed={choice === view} onClick={() => setView(choice)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="spot-page__columns">
        <div className="spot-page__photo">
          {first && last && comparing && <BeforeAfterCompare before={photoUrl(first.id)} after={photoUrl(last.id)} space={name} tags={[photoDay(first, today), photoDay(last, today)]} />}
          {photos.length > 0 && !comparing && <SpotProcess name={name} photos={photos} at={at} today={today} onMove={setMoved} onOpen={viewing.open} />}
          {photos.length === 0 && <p className="empty">這個角度還沒有照片。</p>}
        </div>
        <div className="spot-page__side">
          {shown && !comparing && (
            <div className="spot-page__caption">
              <p aria-live="polite">
                <strong>{photoDay(shown, today)}</strong>
                <span>{shown.stage}</span>
              </p>
              {editable && (
                <button type="button" className="button button--danger-text button--small" aria-label={`移除這張：${photoDay(shown, today)}的照片`} disabled={busy} onClick={() => void removeShown()}>
                  移除這張
                </button>
              )}
            </div>
          )}
          <UndoNotice removal={{ removedLabel: removed?.label ?? '', removals, undo: () => void putBack() }} />
          {comparing && <SpotPairing spot={spot} editable={editable} onPaired={onChange} />}
          {waiting.length > 0 && <p className="hint" role="status">{`${waiting.length} 張等網路就自動存`}</p>}
          <ErrorText message={error} reveal />
        </div>
      </div>
      {editable && (
        <ActionBar>
          <Link className="button button--primary" to={`/cases/${of.id}/spots/${spot.id}/shoot`}>
            {photos.length > 0 ? '照這個角度拍' : '拍第一張'}
          </Link>
        </ActionBar>
      )}
      {viewed >= 0 && (
        <PhotoViewer photos={photos.map((photo) => viewerPhoto(photo.id, `${name} ${photoDay(photo, today)}`, name, photoDay(photo, today), photo.stage))} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />
      )}
    </main>
  )
}

function PhotoSpotPage() {
  const load = useSpotCase()
  const navigate = useNavigate()
  const { value, caseId, spotId, set, reload } = load
  const [params] = useSearchParams()
  const backTo = spaceBackPath(params, caseId) ?? siteTabPath(caseId)
  useWhenRecorded(caseId, reload)
  if (!value) {
    return <SpotLoad load={load} backTo={backTo} />
  }
  const spot = value.spots.find(({ id }) => id === spotId)
  if (!spot) {
    return (
      <main className="page">
        <PageHeader title="同角度拍照" backTo={backTo} />
        <p className="empty">找不到這個角度，可能已經刪除。</p>
      </main>
    )
  }
  return (
    <SpotView
      key={spot.id}
      of={value.of}
      spots={value.spots}
      spot={spot}
      backTo={backTo}
      onChange={(changed) => set({ ...value, spots: value.spots.map((other) => (other.id === changed.id ? changed : other)) })}
      onRemoved={() => void navigate(backTo, { replace: true })}
    />
  )
}

export default PhotoSpotPage
