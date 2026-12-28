import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router'
import { showroomApi } from '../api/showroom.ts'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import TripPlan from '../components/showroom/TripPlan.tsx'
import WalkList from '../components/showroom/WalkList.tsx'
import { formatDay } from '../lib/dateText.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import { showroomPath } from '../lib/shopTag.ts'
import { tripTitle } from '../lib/showroom.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/showroom.css'

function CaseShowroom({ caseId }: { caseId: number }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { value: room, phase, missing, error, reload } = useLoaded(`showroom:${caseId}`, () => showroomApi.get(caseId))
  useWhenRecorded(caseId, reload)

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        reload()
      }
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [reload])

  const trip = room?.trip ?? null
  const planning = room !== null && (trip === null || params.has('plan'))
  const step = room === null ? '' : planning ? 'plan' : 'walk'
  const shownStep = useRef(step)
  const justPlanned = useRef(false)
  const goingBack = useNavigationType() === 'POP'

  useLayoutEffect(() => {
    const changed = shownStep.current !== '' && shownStep.current !== step
    shownStep.current = step
    if (changed && (justPlanned.current || !goingBack)) {
      justPlanned.current = false
      window.scrollTo(0, 0)
    }
  }, [step, goingBack])

  if (missing) {
    return <MissingCasePage title="去挑材料" />
  }
  const past = room !== null && trip !== null && trip.day < room.day
  return (
    <main className="page page--with-bar showroom-page">
      <PageHeader
        title={room && !planning ? tripTitle(trip, room.day) : '這趟要挑什麼'}
        backTo={planning && trip ? showroomPath(caseId) : `/cases/${caseId}?tab=selections`}
        actions={
          room &&
          !planning &&
          !room.archived && (
            <Link className="button button--secondary button--small" to={`${showroomPath(caseId)}?plan`}>
              {past ? '排下一趟' : '改這趟'}
            </Link>
          )
        }
      />
      {!room && phase === 'loading' && <p className="muted">載入中…</p>}
      {!room && phase === 'failed' && <LoadRetryNotice text={`清單讀不到：${error}`} onRetry={reload} />}
      {room && (
        <p className="showroom-place">
          <strong>{room.caseName}</strong>
          {!planning && trip && <span>{formatDay(trip.day)}</span>}
        </p>
      )}
      {room?.archived && <p className="empty">這案已經封存，不用再挑材料。</p>}
      {room && !room.archived && planning && (
        <TripPlan
          caseId={caseId}
          room={room}
          onPlanned={() => {
            justPlanned.current = true
            reload()
            leaveQuietly(() => void navigate(showroomPath(caseId), { replace: true }))
          }}
        />
      )}
      {room && !room.archived && !planning && trip && <WalkList key={trip.day} caseId={caseId} room={room} trip={trip} onChanged={reload} />}
    </main>
  )
}

function ShowroomPage() {
  const { caseId } = useParams()
  return <CaseShowroom key={caseId} caseId={Number(caseId)} />
}

export default ShowroomPage
