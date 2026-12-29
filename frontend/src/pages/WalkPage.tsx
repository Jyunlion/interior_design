import { useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { PunchItemInput } from '../api/types.ts'
import CameraView from '../components/spots/CameraView.tsx'
import DefectDetails from '../components/walk/DefectDetails.tsx'
import RoomTape from '../components/walk/RoomTape.tsx'
import WalkLoad from '../components/walk/WalkLoad.tsx'
import { walkTrades } from '../lib/defectWords.ts'
import { keepRecord } from '../lib/keptRecord.ts'
import { looked, nextRoom, notLookedAt, recordedOnWalk, type ThisVisit, walkRooms } from '../lib/punchWalk.ts'
import { useCamera } from '../lib/useCamera.ts'
import { useHeldShot } from '../lib/useHeldShot.ts'
import { type OpenWalk, punchTabPath, usePunchWalk } from '../lib/usePunchWalk.ts'
import { useGoBack } from '../lib/useSpotCase.ts'
import { useSwipe } from '../lib/useSwipe.ts'
import { errorMessage } from '../api/request.ts'

function Walk({ of, rooms: stored, items, crews, drafts }: OpenWalk) {
  const camera = useCamera()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [visit, setVisit] = useState<ThisVisit>({ found: {}, clear: {} })
  const { state } = useLocation()
  const [recorded, setRecorded] = useState(() => recordedOnWalk(state))
  const [error, setError] = useState('')
  const { shot, take, done, drop } = useHeldShot('punch', of)
  const { ask } = useGoBack(punchTabPath(of.id))
  const asked = params.get('room') ?? ''
  const rooms = walkRooms({ rooms: stored, items, drafts, visit, extra: asked })
  const [first] = useState(() => (rooms.find((room) => !looked(room)) ?? rooms[0]).name)
  const at = Math.max(rooms.findIndex(({ name }) => name === (asked || first)), 0)
  const room = rooms[at]
  const seen = rooms.filter((each) => each.known && looked(each)).length
  const known = rooms.filter((each) => each.known).length

  const goTo = (name: string) => setParams({ room: name }, { replace: true })
  const finish = () => void navigate(`/cases/${of.id}/walk/end`, { state: { recorded } })
  const count = (by: number) => {
    setRecorded((before) => Math.max(before + by, 0))
    setVisit(({ found, clear }) => ({ clear: { ...clear, [room.name]: false }, found: { ...found, [room.name]: Math.max(room.found + by, 0) } }))
  }
  const swipe = useSwipe({ hasPrevious: at > 0, hasNext: at + 1 < rooms.length, onStep: (step) => goTo(rooms[at + step].name) })

  function goOn() {
    const next = nextRoom(rooms, room.name)
    if (next) {
      goTo(next)
    } else {
      finish()
    }
  }

  async function markClear(clear: boolean) {
    setError('')
    setVisit((current) => ({ ...current, clear: { ...current.clear, [room.name]: clear } }))
    if (clear) {
      goOn()
    }
    try {
      await (await keepRecord('room', of, { room: room.name, clear })).finish()
    } catch (failure) {
      setVisit((current) => ({ ...current, clear: { ...current.clear, [room.name]: !clear } }))
      setError(`${room.name}沒存進去：${errorMessage(failure)}`)
    }
  }

  async function shoot(file: File) {
    const value: PunchItemInput = { location: room.name, description: '', trade: '', photoIds: [] }
    await take(file, value)
    count(1)
  }

  function retake() {
    drop()
    count(-1)
  }

  if (shot) {
    return <DefectDetails key={shot.url} room={room.name} shot={shot} items={items} trades={walkTrades(crews, items)} onNext={done} onRetake={retake} onClose={ask} />
  }
  const aside =
    room.found > 0 ? (
      <button type="button" className="spot-camera__side" onClick={goOn}>
        下一間
      </button>
    ) : (
      <button type="button" className="spot-camera__side" aria-pressed={room.clear} onClick={() => void markClear(!room.clear)}>
        {room.clear ? '✓ 沒問題' : '沒問題'}
      </button>
    )
  return (
    <CameraView
      camera={camera}
      title={room.name}
      place={known > 0 ? `看過 ${seen}／${known}` : undefined}
      references={[]}
      ratio={null}
      blank="拍下要改的地方"
      strip={
        <>
          {error && (
            <p className="spot-camera__error" role="alert">
              {error}
            </p>
          )}
          <RoomTape rooms={rooms} current={room.name} onChoose={goTo} />
        </>
      }
      aside={aside}
      swipe={swipe.handlers}
      onShot={shoot}
      onSkip={finish}
      skipLabel={notLookedAt(rooms).length > 0 ? '先到這裡' : '走完了'}
      onClose={ask}
    />
  )
}

function WalkPage() {
  const { load, walk, caseId } = usePunchWalk()
  const backTo = punchTabPath(caseId)
  if (!walk) {
    return <WalkLoad title="逐間拍缺失" load={load} backTo={backTo} />
  }
  return walk.of.archivedAt ? <Navigate to={backTo} replace /> : <Walk {...walk} />
}

export default WalkPage
