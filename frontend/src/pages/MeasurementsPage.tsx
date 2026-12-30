import { type FocusEvent, type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useParams, useSearchParams } from 'react-router'
import type { Case, Measurement } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import MeasuredCaseArea from '../components/MeasuredCaseArea.tsx'
import MeasurementConflict from '../components/MeasurementConflict.tsx'
import MeasurementRow from '../components/MeasurementRow.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import DesignIcon from '../components/DesignIcon.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import DimensionEditor from '../components/dimensions/DimensionEditor.tsx'
import PhotoStrip from '../components/dimensions/PhotoStrip.tsx'
import SpaceNamePicks from '../components/SpaceNamePicks.tsx'
import UndoNotice from '../components/UndoNotice.tsx'
import { useMeasurePhotos } from '../lib/useMeasurePhotos.ts'
import { rowOutline, sharedScale } from '../lib/roomOutline.ts'
import { useCaseRooms } from '../lib/caseRooms.ts'
import { formatShortDateTime } from '../lib/format.ts'
import { clearLocalMeasurements, loadLocalMeasurements, saveLocalMeasurements, type LocalMeasurements } from '../lib/localDrafts.ts'
import {
  draftMeasurement,
  matchesSaved,
  measurementDrafts,
  type MeasurementDraft,
  type MeasurementField,
  measurementsBasis,
  newOpening,
  nextMeasurement,
  nextSpaceName,
  type OpeningDraft,
  type OpeningKind,
  parseMeasurements,
  spaceNames,
  totalPingTenths,
} from '../lib/measurements.ts'
import { fillBlanks, type FilledRoom, filledText } from '../lib/takeSize.ts'
import { isOnline } from '../lib/network.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { type MeasureStop, nextStop, spaceOf } from '../lib/measureEntry.ts'
import { keepKeyboard } from '../lib/focus.ts'
import { keptOnPhoneText } from '../lib/saveStatus.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import { useKeyboardInset } from '../lib/useKeyboardInset.ts'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'
import { errorMessage } from '../api/request.ts'

type Fill = { text: string; space: string; before: MeasurementDraft[]; stored: boolean }

const sampleRows: SketchRow[] = [
  { name: '客廳', detail: '長 500 × 寬 400 cm', end: '6.0 坪' },
  { name: '客廳凸窗', detail: '長 180 × 寬 60 cm', end: '0.3 坪' },
  { name: '主臥', detail: '長 400 × 寬 300 cm', end: '3.6 坪' },
]

function MeasurementsPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const { rooms } = useCaseRooms(caseId)
  const [linkedSpace] = useState(() => params.get('space'))
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [drafts, setDrafts] = useState<MeasurementDraft[] | null>(null)
  const [savedSpaces, setSavedSpaces] = useState<Measurement[]>([])
  const [conflict, setConflict] = useState<LocalMeasurements | null>(null)
  const [restoredAt, setRestoredAt] = useState<string | null>(null)
  const [stashedAt, setStashedAt] = useState<Date | null>(null)
  const latest = useRef<MeasurementDraft[] | null>(null)
  const measure = useMeasurePhotos({ id: caseId, name: caseData?.name ?? '' })
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<{ key: string; field: MeasurementField } | null>(null)
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [last, setLast] = useState<MeasureStop | null>(null)
  const [adding, setAdding] = useState(false)
  const [fill, setFill] = useState<Fill | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const wide = useWideScreen()
  const landing = useRef<'start' | 'nearest'>('nearest')
  const bar = useRef<HTMLDivElement>(null)
  useKeyboardInset(bar)
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const focusNext = useRef<string | null>(null)

  function showDrafts(next: MeasurementDraft[]) {
    latest.current = next
    setDrafts(next)
  }

  function showSaved(items: Measurement[]) {
    showDrafts(measurementDrafts(items))
    setDirty(false)
    setRestoredAt(null)
    setStashedAt(null)
    setConflict(null)
  }

  function showUnsaved(local: LocalMeasurements) {
    showDrafts(local.drafts)
    setDirty(true)
    setRestoredAt(local.savedAt)
    setStashedAt(new Date(local.savedAt))
    setConflict(null)
  }

  function discardUnsaved() {
    clearLocalMeasurements(caseId)
    showSaved(savedSpaces)
    setError('')
    setInvalid(null)
  }

  function continueUnsaved(local: LocalMeasurements) {
    saveLocalMeasurements(caseId, savedSpaces, local.drafts, new Date(local.savedAt))
    showUnsaved(local)
  }

  useEffect(() => {
    Promise.all([casePageApi.getCase(caseId), casePageApi.listMeasurements(caseId)])
      .then(([loadedCase, items]) => {
        setCaseData(loadedCase)
        setSavedSpaces(items)
        const local = loadLocalMeasurements(caseId)
        if (local && !matchesSaved(local.drafts, items)) {
          if (local.basis === measurementsBasis(items)) {
            showUnsaved(local)
          } else {
            setConflict(local)
          }
          return
        }
        clearLocalMeasurements(caseId)
        showSaved(items)
      })
      .then(() => setOpen(latest.current?.find(({ name }) => name === linkedSpace)?.key ?? null))
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, linkedSpace])

  function goTo(stop: MeasureStop) {
    const id = `${stop.key}-${stop.field}`
    const place = drafts && spaceOf(drafts, stop.key)?.key
    if (place && place !== open) {
      landing.current = 'start'
      focusNext.current = id
      flushSync(() => setOpen(place))
    } else {
      inputs.current.get(id)?.focus()
    }
  }

  function goNext(from: MeasureStop | null) {
    const next = drafts && open ? nextStop(drafts, open, from) : null
    if (next) {
      setAdding(false)
      goTo(next)
    } else {
      setAdding(true)
    }
  }

  function toggle(key: string) {
    landing.current = 'nearest'
    setLast(null)
    setAdding(false)
    setOpen(open === key ? null : key)
  }

  function bind(key: string, field: MeasureStop['field']) {
    const id = `${key}-${field}`
    return {
      enterKeyHint: 'next' as const,
      onFocus: (event: FocusEvent<HTMLInputElement>) => {
        setLast({ key, field })
        if (event.target.inputMode === 'numeric') {
          event.target.select()
        }
      },
      onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          goNext({ key, field })
        }
      },
      ref: (element: HTMLInputElement | null) => {
        if (element) {
          inputs.current.set(id, element)
          if (focusNext.current === id) {
            focusNext.current = null
            element.focus()
          }
        } else {
          inputs.current.delete(id)
        }
      },
      'aria-invalid': invalid?.key === key && invalid.field === field ? true : undefined,
    }
  }

  function change(next: MeasurementDraft[]) {
    showDrafts(next)
    setDirty(true)
    setStatus('')
    setFill(null)
    saveLocalMeasurements(caseId, savedSpaces, next)
    setStashedAt(new Date())
  }

  const removal = useUndoableRemoval(drafts ?? [], change)

  useEffect(() => {
    if (open) {
      document.getElementById(`space-${open}`)?.scrollIntoView?.({ block: landing.current, behavior: 'auto' })
    }
  }, [open])

  function update(key: string, patch: Partial<MeasurementDraft>) {
    if (!drafts) {
      return
    }
    const openings = drafts.find((d) => d.key === key)?.openings ?? []
    if (invalid && (invalid.key === key || openings.some((opening) => opening.key === invalid.key))) {
      setInvalid(null)
      setError('')
    }
    change(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  }

  function addOpening(draft: MeasurementDraft, kind: OpeningKind) {
    const opening = newOpening(drafts ?? [], kind)
    if (!opening.width) {
      focusNext.current = `${opening.key}-width`
    }
    update(draft.key, { openings: [...draft.openings, opening] })
  }

  function updateOpening(draft: MeasurementDraft, key: string, patch: Partial<OpeningDraft>) {
    update(draft.key, { openings: draft.openings.map((opening) => (opening.key === key ? { ...opening, ...patch } : opening)) })
  }

  function add(base: string) {
    if (!drafts) {
      return
    }
    const draft = nextMeasurement(drafts, base ? nextSpaceName(drafts, base) : '')
    focusNext.current = `${draft.key}-${base ? 'length' : 'name'}`
    landing.current = 'start'
    setAdding(false)
    setOpen(draft.key)
    change([...drafts, draft])
  }

  async function save(drafts: MeasurementDraft[], stayIn?: string): Promise<boolean> {
    const parsed = parseMeasurements(drafts)
    if ('error' in parsed) {
      setError(parsed.error)
      setInvalid({ key: parsed.key, field: parsed.field })
      goTo(parsed)
      return false
    }
    setBusy(true)
    setError('')
    try {
      const saved = await casesApi.replaceMeasurements(caseId, parsed.items)
      setSavedSpaces(saved)
      if (latest.current === drafts) {
        clearLocalMeasurements(caseId)
        showSaved(saved)
        if (stayIn !== undefined) {
          setOpen(latest.current?.find(({ name }) => name === stayIn.trim())?.key ?? null)
        }
      } else if (latest.current) {
        saveLocalMeasurements(caseId, saved, latest.current)
      }
      setStatus(`已儲存 ${saved.length} 個空間`)
      measure.reload()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const saveNow = useUnsavedEdit({ dirty: dirty && drafts !== null, what: '丈量尺寸', save: async () => (drafts ? save(drafts) : true), element: form, notSent: true })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void saveNow()
  }

  function fillIn(next: MeasurementDraft[], rooms: FilledRoom[]) {
    const before = drafts ?? []
    const stored = !dirty && isOnline() && 'items' in parseMeasurements(next)
    const [{ space }] = rooms
    landing.current = 'nearest'
    change(next)
    setOpen(next.find(({ name }) => name.trim() === space.trim())?.key ?? open)
    setFill({ text: filledText(rooms), space, before, stored })
    if (stored) {
      void save(next, space)
    }
  }

  function undoFill({ space, before, stored }: Fill) {
    change(before)
    if (stored) {
      void save(before, space)
    }
  }

  const saved = (drafts ?? []).map(draftMeasurement).filter((m) => m !== null)
  const total = totalPingTenths(saved)
  const scale = sharedScale(saved, rowOutline)

  const editing = drafts?.some(({ key }) => key === open) ? open : null
  const upcoming = drafts && editing ? nextStop(drafts, editing, last) : null
  const staysHere = drafts !== null && upcoming !== null && spaceOf(drafts, upcoming.key)?.key === editing
  const picking = drafts !== null && (adding || drafts.length === 0)
  const used = new Set(drafts?.map(({ name }) => name.trim()))

  const photosOf = (name: string) => ({
    space: name.trim(),
    photos: measure.photos.filter(({ space }) => space === name.trim()),
    waiting: measure.waiting.filter(({ space }) => space === name.trim()),
  })
  const unplaced = {
    space: '',
    photos: measure.photos.filter(({ space }) => !used.has(space)),
    waiting: measure.waiting.filter(({ space }) => !used.has(space)),
  }
  const spaces = [...new Set([...used, ...rooms, ...(measure.session ? [measure.session.opened.space] : []), ...spaceNames])].filter(Boolean)

  const notTaken = drafts && !measure.session ? fillBlanks(drafts, [...measure.photos, ...measure.waiting]) : { drafts: [], rooms: [] }

  const help = <HelpFold topic="坪數怎麼算">坪＝m² ÷ 3.3058；周長以台尺（30.3 cm）計；牆面＝周長 × 天花高，扣掉門窗，有填天花高才算；天花面積和地坪相同。都取到小數一位。</HelpFold>

  return (
    <main className={picking ? 'page page--with-bar page--wide desk page--picking' : 'page page--with-bar page--wide desk'}>
      <PageHeader
        title="丈量尺寸"
        icon={<DesignIcon shape="measurements" />}
        backTo={spaceBackPath(params, caseId) ?? `/cases/${caseId}?tab=design`}
        actions={
          <Link className="button button--quiet" to={`/cases/${caseId}?tab=quotes`}>
            回報價
          </Link>
        }
      />
      {caseData && <p className="sheet-case">{caseData.name}</p>}
      {conflict && (
        <MeasurementConflict saved={savedSpaces} local={conflict} onUseLocal={() => continueUnsaved(conflict)} onUseSaved={discardUnsaved} />
      )}
      {restoredAt && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restoredAt)} 還沒儲存的丈量。`} action="放棄修改" disabled={busy} onDiscard={discardUnsaved} />}
      {drafts && (
        <form ref={form} className="stack" onSubmit={handleSubmit}>
          {!fill && notTaken.rooms.length > 0 && (
            <div className="notice notice--action">
              <span>照片上量好、丈量還空著：{filledText(notTaken.rooms)}</span>
              <button type="button" className="button button--secondary button--small" aria-label="把照片上的尺寸帶入丈量" disabled={busy} onClick={() => fillIn(notTaken.drafts, notTaken.rooms)}>
                帶入
              </button>
            </div>
          )}
          {drafts.length === 0 ? (
            <EmptySketch title="還沒有量好的空間" rows={sampleRows} />
          ) : (
            <>
              <div className="desk__side">
                {caseData && <MeasuredCaseArea caseData={caseData} totalTenths={total} count={saved.length} onUpdated={setCaseData} />}
                {wide && help}
              </div>
              <div className="desk__main">
                <ul className="group measure-rows">
                  {drafts.map((draft) => (
                    <MeasurementRow
                      key={draft.key}
                      draft={draft}
                      open={draft.key === editing}
                      error={invalid && spaceOf([draft], invalid.key) ? error : ''}
                      bind={bind}
                      onToggle={() => toggle(draft.key)}
                      onUpdate={(patch) => update(draft.key, patch)}
                      onAddOpening={(kind) => addOpening(draft, kind)}
                      onUpdateOpening={(key, patch) => updateOpening(draft, key, patch)}
                      removal={removal}
                      scale={scale}
                      photoCount={photosOf(draft.name).photos.length + photosOf(draft.name).waiting.length}
                      photos={draft.name.trim() && <PhotoStrip {...photosOf(draft.name)} measure={measure} />}
                    />
                  ))}
                </ul>
              </div>
            </>
          )}
          <UndoNotice removal={removal} reveal />
          {(drafts.length === 0 || unplaced.photos.length + unplaced.waiting.length > 0) && (
            <section className="stack" aria-labelledby="measure-photos-title">
              <h2 id="measure-photos-title">{drafts.length === 0 ? '丈量照片' : '其他丈量照片'}</h2>
              <PhotoStrip {...unplaced} measure={measure} />
            </section>
          )}
          <ErrorText message={measure.problem} reveal />
          {!(wide && drafts.length > 0) && help}
          {!invalid && <ErrorText message={error} reveal />}
          <div ref={bar} className="measure-bar">
            <ActionBar
              status={dirty && !busy ? keptOnPhoneText(stashedAt) : status}
              notice={
                fill ? (
                  <div className="notice notice--action measure-filled" role="status">
                    <span>已帶入丈量：{fill.text}</span>
                    <button type="button" className="button button--quiet button--small" aria-label="復原帶入丈量" disabled={busy} onClick={() => undoFill(fill)}>
                      復原
                    </button>
                  </div>
                ) : (
                  picking && <SpaceNamePicks rooms={rooms} used={used} onPick={add} />
                )
              }
            >
              {(dirty || busy) && (
                <button className={`button ${editing ? 'button--secondary' : 'button--primary'}`} type="submit" disabled={busy || !dirty}>
                  儲存丈量
                </button>
              )}
              {drafts.length > 0 && (
                <button type="button" className={`button ${editing || dirty || busy ? 'button--secondary' : 'button--primary'}`} aria-expanded={picking} onClick={() => {
                  setFill(null)
                  setAdding(!adding)
                }}>
                  ＋ 加空間
                </button>
              )}
              {editing && (
                <button type="button" className="button button--primary" onMouseDown={keepKeyboard} onClick={() => goNext(last)}>
                  {staysHere ? '下一格' : '下一個空間'}
                </button>
              )}
            </ActionBar>
          </div>
        </form>
      )}
      {!drafts && <ErrorText message={error} />}
      {measure.session && (
        <DimensionEditor
          key={measure.session.url}
          session={measure.session}
          spaces={spaces}
          drafts={drafts}
          onTake={(next, filled) => {
            measure.taken()
            fillIn(next, [filled])
          }}
          onRemovePhoto={measure.remove}
          onClose={measure.close}
        />
      )}
    </main>
  )
}

export default MeasurementsPage
