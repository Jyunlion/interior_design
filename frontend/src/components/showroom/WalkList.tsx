import { useRef, useState } from 'react'
import { agendaApi } from '../../api/agenda.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { showroomApi } from '../../api/showroom.ts'
import { selectionsApi } from '../../api/selections.ts'
import type { Selection, Showroom, ShowroomTrip } from '../../api/types.ts'
import { formatDay } from '../../lib/dateText.ts'
import { randomKey } from '../../lib/randomKey.ts'
import { picksPlace } from '../../lib/selectionPicks.ts'
import { seenPriceText, specMissing } from '../../lib/shopTag.ts'
import { type CandidateDraft, isCandidateDraft, leftText, type ShowroomGrouping, showroomMessage, tripCandidates, walkGroups, walkItems, type WalkItem } from '../../lib/showroom.ts'
import { useGuardedSend } from '../../lib/unsavedEdits.ts'
import { useHeldShot } from '../../lib/useHeldShot.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import { useWideScreen } from '../../lib/useWideScreen.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import QuickButton from '../quick/QuickButton.tsx'
import ShareActions from '../ShareActions.tsx'
import UndoNotice from '../UndoNotice.tsx'
import BeforeSending from './BeforeSending.tsx'
import ShotForm from './ShotForm.tsx'
import WalkItemCard from './WalkItemCard.tsx'

type Props = { caseId: number; room: Showroom; trip: ShowroomTrip; onChanged: () => void }

type Taken = { value: CandidateDraft; files: File[] }

const notSaved = '這一款還沒存到，照片還在這裡'

function WalkList({ caseId, room, trip, onChanged }: Props) {
  const of = { id: caseId, name: room.caseName }
  const wide = useWideScreen()
  const drafts = useUnsavedDrafts().filter((draft) => draft.caseId === caseId)
  const [by, setBy] = useState<ShowroomGrouping>(trip.stops.length > 0 ? 'stop' : 'space')
  const [onlyLeft, setOnlyLeft] = useState(false)
  const [taken, setTaken] = useState<Taken | null>(null)
  const [dropped, setDropped] = useState<Taken | null>(null)
  const [error, setError] = useState('')
  const [shotError, setShotError] = useState('')
  const [token, setToken] = useState('')
  const next = useRef<{ item: WalkItem; photo: File } | null>(null)
  const last = useRef({ unit: '片', vendor: '' })
  const { shot, take, done, drop } = useHeldShot('candidate', of)
  const { busy, run } = useSingleRun()
  const viewing = usePhotoViewing()

  const items = walkItems(trip, room.selections, drafts, taken?.value.shot, room.ordered)
  const groups = walkGroups(trip, items, by)
  const left = items.filter(({ state }) => state !== 'decided').length
  const candidates = tripCandidates(items, trip, room.day)
  const sentIds = candidates.sent.flatMap(({ options }) => options.map(({ id }) => id))
  const unnamed = items.flatMap(({ options, chosen }) => [...options, ...(chosen ? [chosen] : [])]).filter(specMissing).length
  const unsent = drafts.filter(isCandidateDraft).length
  const photos = items.flatMap(({ title, options, chosen }) => [...options, ...(chosen ? [chosen] : [])].flatMap(({ photoIds, spec, seenAtShop }) => photoIds.map((id) => viewerPhoto(id, spec, title, spec, seenPriceText(seenAtShop)))))
  const viewed = photos.findIndex(({ item }) => item.id === viewing.viewed)

  async function hold(shown: Taken) {
    const [first, ...tags] = shown.files
    setShotError('')
    setDropped(null)
    setTaken(shown)
    try {
      await take(first, shown.value, tags)
    } catch (failure) {
      setTaken(null)
      setError(`照片沒有留住：${errorMessage(failure)}`)
    }
  }

  function start(item: WalkItem, photo: File) {
    const vendor = item.stop || (trip.stops.length === 1 ? trip.stops[0] : last.current.vendor)
    void hold({ value: { location: item.location, item: item.item, spec: '', price: '', unit: last.current.unit, vendor, photoIds: [], chosen: false, shot: randomKey() }, files: [photo] })
  }

  function change(changes: Partial<CandidateDraft>) {
    if (taken && shot) {
      const value = { ...taken.value, ...changes }
      last.current = { unit: value.unit, vendor: value.vendor }
      setTaken({ ...taken, value })
      shot.change(value)
    }
  }

  async function addTag(photo: File): Promise<boolean> {
    const kept = (await shot?.addPhoto(photo)) ?? false
    if (kept) {
      setTaken((current) => current && { ...current, files: [...current.files, photo] })
    }
    return kept
  }

  async function save(chosen: boolean): Promise<boolean> {
    if (!shot || !taken) {
      return false
    }
    try {
      shot.change({ ...taken.value, chosen })
      await shot.finish()
    } catch (failure) {
      shot.change(taken.value)
      setShotError(`${notSaved}：${errorMessage(failure)}`)
      return false
    }
    done()
    setTaken(null)
    setShotError('')
    startNext()
    return true
  }

  function startNext() {
    const waiting = next.current
    next.current = null
    if (waiting) {
      start(waiting.item, waiting.photo)
    }
  }

  function discard() {
    drop()
    setDropped(taken)
    setTaken(null)
    startNext()
  }

  const choose = (selection: Selection, chosen: boolean) =>
    void run(async () => {
      try {
        await agendaApi.choose(selection.id, chosen)
        setError('')
        onChanged()
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  const share = useGuardedSend(async () => {
    try {
      setToken((await selectionsApi.selectionsLink(caseId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  async function shared() {
    try {
      await showroomApi.asked(caseId, sentIds)
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function readyFor(): boolean {
    if (taken) {
      setShotError('先把這一款存好，再拍別項')
    }
    return !taken
  }

  return (
    <>
      <div className="showroom-top">
        <p className="showroom-left" role="status">
          {leftText(items)}
        </p>
        {unnamed > 0 && <p className="text-warning">{unnamed} 款還沒補型號，點「補型號」照著標籤的照片打上去。</p>}
        {trip.stops.length > 0 && (
          <div className="segmented" role="group" aria-label="怎麼排">
            {(['stop', 'space'] as const).map((key) => (
              <button key={key} type="button" className={`segmented__option${by === key ? ' segmented__option--active' : ''}`} aria-pressed={by === key} onClick={() => setBy(key)}>
                {key === 'stop' ? '依店家' : '依空間'}
              </button>
            ))}
          </div>
        )}
      </div>
      <ErrorText message={error} reveal />
      <UndoNotice reveal removal={{ removedLabel: dropped ? `${dropped.value.item}的照片` : '', removals: dropped ? 1 : 0, undo: () => dropped && void hold(dropped), done: '沒留下' }} />
      {groups.map((group) => {
        const shown = onlyLeft ? group.items.filter(({ state }) => state !== 'decided') : group.items
        const returning = room.samples.filter(({ vendor }) => vendor === group.stop)
        return (
          shown.length > 0 && (
            <section key={group.name} className="showroom-stop" aria-label={group.name}>
              <header className="showroom-stop__head">
                <h2>{group.name}</h2>
                <span>{group.left > 0 ? `還差 ${group.left} 項` : '✓ 都定了'}</span>
              </header>
              {returning.length > 0 && (
                <p className="showroom-stop__return">
                  順便還樣品：{returning.map(({ name, returnOn }) => `${name || '沒寫名稱的'}（${formatDay(returnOn)}要還）`).join('、')}
                </p>
              )}
              <ul>
                {shown.map((item) => (
                  <WalkItemCard
                    key={item.key}
                    item={item}
                    caseId={caseId}
                    stops={trip.stops}
                    withSpace={by === 'stop'}
                    busy={busy}
                    ready={readyFor}
                    onPhoto={(photo) => start(item, photo)}
                    onChoose={choose}
                    onView={viewing.open}
                    onSaved={onChanged}
                    shooting={
                      taken &&
                      taken.value.location === item.location &&
                      taken.value.item === item.item &&
                      (shot ? (
                        <ShotForm
                          key={taken.value.shot}
                          title={item.title}
                          value={taken.value}
                          shot={shot}
                          tags={taken.files.slice(1)}
                          stops={trip.stops}
                          busy={busy}
                          error={shotError}
                          onChange={change}
                          onTag={addTag}
                          onDrop={discard}
                          onSave={async (chosen, photo) => {
                            next.current = photo ? { item, photo } : next.current
                            let saved = false
                            await run(async () => {
                              saved = await save(chosen)
                            })
                            return saved
                          }}
                        />
                      ) : (
                        <p className="muted" role="status">
                          照片處理中…
                        </p>
                      ))
                    }
                  />
                ))}
              </ul>
            </section>
          )
        )
      })}
      {token && candidates.sent.length > 0 && (
        <ShareActions
          reveal
          token={token}
          place={picksPlace(sentIds)}
          title="把候選傳給業主"
          message={showroomMessage(room, candidates.sent)}
          onShared={() => void shared()}
          onClose={() => setToken('')}
          extra={<BeforeSending caseId={caseId} candidates={candidates} unnamed={candidates.sent.some(({ options }) => options.some(specMissing))} />}
        />
      )}
      <ActionBar status={unsent > 0 && !taken ? `${unsent} 款還沒存進系統，存好才傳得出去` : undefined} statusTone="due">
        {(left > 0 || onlyLeft) && (
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              setOnlyLeft(!onlyLeft)
              window.scrollTo(0, 0)
            }}
          >
            {onlyLeft ? '看全部' : `還差 ${left} 項`}
          </button>
        )}
        {candidates.sent.length > 0 && !token && (
          <button type="button" className="button button--primary" disabled={unsent > 0} onClick={() => share()}>
            候選傳給業主
          </button>
        )}
        {!wide && <QuickButton pageCase={of} />}
      </ActionBar>
      {viewed >= 0 && <PhotoViewer photos={photos} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />}
    </>
  )
}

export default WalkList
