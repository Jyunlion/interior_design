import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { planImageUrl, plansApi } from '../api/plans.ts'
import type { DrawingPlan, PlanItem, PlanPin, PlanPinKind, PunchItemInput } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import PlacingBar from '../components/plan/PlacingBar.tsx'
import PlanImageSetup from '../components/plan/PlanImageSetup.tsx'
import PlanLayers from '../components/plan/PlanLayers.tsx'
import PlanMark from '../components/plan/PlanMark.tsx'
import PlanPicker from '../components/plan/PlanPicker.tsx'
import PlanPinCard from '../components/plan/PlanPinCard.tsx'
import PlanRows, { PlanRowDetail } from '../components/plan/PlanRows.tsx'
import PlanSheet from '../components/plan/PlanSheet.tsx'
import PlanStage, { type PlanStageHandle } from '../components/plan/PlanStage.tsx'
import { drawingPath } from '../lib/drawingUpdates.ts'
import { itemKey, itemName, marksFor, nextUnplaced, numbersElsewhere, pinsPath, type PlanEntry, planEntries, signedWithoutPins, unplacedItems, viewerName, viewersCountingDifferently } from '../lib/planPins.ts'
import type { Point } from '../lib/planView.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import '../styles/plan.css'
import { punchApi } from '../api/punch.ts'
import { errorMessage } from '../api/request.ts'

type Step =
  | { name: 'browse' }
  | { name: 'card'; pinId: number; added?: boolean }
  | { name: 'list'; pinIds?: number[] }
  | { name: 'place'; item?: PlanItem; point?: Point }
  | { name: 'move'; pin: PlanPin; point: Point }
  | { name: 'page' }

const browsing: Step = { name: 'browse' }

const isItem = (key: string) => (item: PlanItem) => itemKey(item) === key || (item.options ?? []).some((id) => itemKey({ kind: item.kind, id }) === key)

function openingStep(plan: DrawingPlan, params: URLSearchParams): Step {
  const pinId = Number(params.get('pin'))
  if (plan.marks.some(({ id }) => id === pinId)) {
    return { name: 'card', pinId }
  }
  const item = plan.items.find(isItem(params.get('item') ?? ''))
  return item ? { name: 'place', item } : browsing
}

function DrawingPinsPage() {
  const { caseId, groupId } = useParams()
  return <DrawingPins key={`${caseId}-${groupId}`} caseId={Number(caseId)} groupId={Number(groupId)} />
}

function DrawingPins({ caseId, groupId }: { caseId: number; groupId: number }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [plan, setPlan] = useState<DrawingPlan | null>(null)
  const [step, setStep] = useState<Step>(browsing)
  const [hidden, setHidden] = useState<PlanPinKind[]>([])
  const [lastKind, setLastKind] = useState<PlanPinKind | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stage = useRef<PlanStageHandle>(null)
  const opened = useRef(false)
  const changedDocument = useRef(0)
  const [viewing, setViewing] = useState('')

  const { load } = useFreshLoad(
    groupId,
    () => plansApi.plan(caseId, groupId),
    (found) => {
      setPlan(found)
      if (!opened.current) {
        opened.current = true
        setStep(openingStep(found, params))
      }
    },
    (failure) => setError(errorMessage(failure)),
  )

  useEffect(() => {
    document.documentElement.classList.add('plan-open')
    return () => document.documentElement.classList.remove('plan-open')
  }, [])

  useEffect(() => {
    const finish = () => {
      if (changedDocument.current) {
        plansApi.finish(changedDocument.current)
        changedDocument.current = 0
      }
    }
    const finishWhenHidden = () => {
      if (document.visibilityState === 'hidden') {
        finish()
      }
    }
    document.addEventListener('visibilitychange', finishWhenHidden)
    return () => {
      document.removeEventListener('visibilitychange', finishWhenHidden)
      finish()
    }
  }, [])

  const viewer = plan?.viewers?.find((candidate) => viewerName(candidate) === viewing)
  const marks = useMemo(() => marksFor(plan?.marks ?? [], viewer), [plan, viewer])
  const entries = useMemo(() => (plan ? planEntries(marks, plan.items) : []), [plan, marks])
  const backTo = drawingPath(caseId, groupId)

  async function run(change: () => Promise<DrawingPlan>, then: (changed: DrawingPlan) => Step): Promise<boolean> {
    setBusy(true)
    try {
      const changed = await change()
      changedDocument.current = changed.documentId
      setPlan(changed)
      setStep(then(changed))
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      void load()
      return false
    } finally {
      setBusy(false)
    }
  }

  if (!plan) {
    return (
      <main className="plan-view">
        <header className="plan-top">
          <Link className="plan-top__back" to={backTo} aria-label="返回">
            ‹
          </Link>
          <h1>標位置</h1>
        </header>
        {error ? <ErrorText message={error} /> : <p className="muted plan-stage__state">載入中…</p>}
      </main>
    )
  }

  const add = (point: Point, item: Pick<PlanItem, 'kind' | 'id'>, note = '') => {
    setLastKind(item.kind)
    setHidden((kinds) => kinds.filter((kind) => kind !== item.kind))
    const known = new Set(plan.marks.map(({ id }) => id))
    return run(
      () => plansApi.add(plan.documentId, { kind: item.kind, itemId: item.id, note, ...point }),
      (changed) => {
        const added = changed.marks.find(({ id }) => !known.has(id))
        return added ? { name: 'card', pinId: added.id, added: true } : browsing
      },
    )
  }

  async function addDefect(point: Point, input: PunchItemInput): Promise<boolean> {
    try {
      const { id } = await punchApi.createPunchItem(caseId, input)
      await add(point, { kind: 'punch', id })
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  function startPlacing(item?: PlanItem) {
    setViewing('')
    setStep({ name: 'place', item })
  }

  const open = (pins: PlanPin[]) => setStep(pins.length === 1 ? { name: 'card', pinId: pins[0].id } : { name: 'list', pinIds: pins.map(({ id }) => id) })

  function openEntry({ pin }: PlanEntry) {
    setHidden((kinds) => kinds.filter((kind) => kind !== pin.kind))
    setStep({ name: 'card', pinId: pin.id })
    stage.current?.show(pin)
  }

  const settingUp = plan.image === '' || step.name === 'page'
  const unplaced = unplacedItems(plan)
  const placing = step.name === 'place' || step.name === 'move'
  const countingDifferently = viewersCountingDifferently(plan.marks, plan.viewers)
  const shownMarks = marks.filter((mark) => !hidden.includes(mark.kind) && !(step.name === 'move' && step.pin.id === mark.id))
  const point = placing ? step.point : undefined
  const draftKind = step.name === 'move' ? step.pin.kind : step.name === 'place' ? step.item?.kind : undefined
  const setPoint = (next: Point) => setStep((current) => (current.name === 'place' || current.name === 'move' ? { ...current, point: next } : current))
  const chosenKind = lastKind ?? unplaced[0]?.kind ?? 'note'

  return (
    <main className="plan-view">
      <header className="plan-top">
        <Link className="plan-top__back" to={backTo} aria-label="返回">
          ‹
        </Link>
        <h1 className={plan.drawings.length > 1 ? 'visually-hidden' : undefined}>{plan.title}</h1>
        {plan.drawings.length > 1 && (
          <select className="plan-top__drawing" aria-label="換一張圖" value={groupId} onChange={(event) => navigate(pinsPath(caseId, Number(event.target.value)), { replace: true })}>
            {plan.drawings.map((drawing) => (
              <option key={drawing.groupId} value={drawing.groupId}>
                {drawing.title}
                {drawing.pins > 0 && `（${drawing.pins}）`}
              </option>
            ))}
          </select>
        )}
        <span className="badge">第 {plan.version} 版</span>
      </header>
      {plan.signed && plan.marks.length > 0 && !settingUp && <p className="plan-signed">{signedWithoutPins}</p>}
      {!settingUp && <PlanLayers marks={marks} hidden={hidden} onToggle={(kind) => setHidden((kinds) => (kinds.includes(kind) ? kinds.filter((other) => other !== kind) : [...kinds, kind]))} />}
      {plan.unchecked && !settingUp && !placing && (
        <div className="notice notice--warning plan-check">
          <p>圖面換過了，看一下 {plan.marks.length} 個圖釘還對不對。核對前師傅和業主看不到圖釘。</p>
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void run(() => plansApi.markChecked(plan.documentId), () => browsing)}>
            位置都對
          </button>
        </div>
      )}
      {viewer && !settingUp && (
        <div className="plan-as" role="status">
          <span>{viewerName(viewer)}看到的圖和號碼</span>
          <button type="button" className="button button--quiet button--small" onClick={() => setViewing('')}>
            回到我的
          </button>
        </div>
      )}
      {step.name === 'browse' && !viewer && !settingUp && (plan.pages ?? 0) > 1 && (
        <div className="plan-as plan-as--quiet">
          <span>
            這份 PDF 的第 {plan.page}／{plan.pages} 頁
          </span>
          <button type="button" className="button button--quiet button--small" onClick={() => setStep({ name: 'page' })}>
            換一頁
          </button>
        </div>
      )}
      <ErrorText message={error} />
      {settingUp ? (
        <PlanImageSetup
          key={plan.documentId}
          plan={plan}
          onReady={(ready) => {
            setPlan(ready)
            setStep((current) => (current.name === 'page' ? browsing : current))
          }}
          onCancel={step.name === 'page' ? () => setStep(browsing) : undefined}
        />
      ) : (
        <PlanStage
          key={plan.image}
          ref={stage}
          src={planImageUrl(plan.documentId, plan.image)}
          label={`${plan.title}，${plan.marks.length} 個圖釘。方向鍵移動，加減鍵縮放。`}
          marks={shownMarks}
          selected={step.name === 'card' ? step.pinId : undefined}
          draft={point && { point, kind: draftKind }}
          onDraft={placing && !busy ? setPoint : undefined}
          onPoint={placing && !busy ? setPoint : undefined}
          onPins={open}
          onEmpty={() => setStep(browsing)}
        />
      )}
      {!settingUp && (
        <div className="plan-panel">
          {step.name === 'browse' && (
            <div className="plan-bar">
              <button type="button" className="button button--secondary" onClick={() => setStep({ name: 'list' })}>
                清單{unplaced.length > 0 && `・還沒標 ${unplaced.length}`}
              </button>
              <button type="button" className="button button--primary" onClick={() => startPlacing()}>
                標位置
              </button>
            </div>
          )}
          {step.name === 'card' && (
            <PlanPinCard
              key={step.pinId}
              caseId={caseId}
              entry={entries.find(({ pin }) => pin.id === step.pinId)}
              added={step.added}
              next={step.added ? nextUnplaced(plan, entries.find(({ pin }) => pin.id === step.pinId)?.pin.kind ?? 'note') : undefined}
              elsewhere={plan.marks.filter(({ id }) => !viewer && id === step.pinId).map((pin) => numbersElsewhere(pin, plan.viewers)).join('')}
              busy={busy}
              onClose={() => setStep(browsing)}
              onMove={(pin) => setStep({ name: 'move', pin, point: { x: pin.x, y: pin.y } })}
              onNote={(pin, note) => run(() => plansApi.change(pin.id, { note, x: pin.x, y: pin.y }), () => ({ name: 'card', pinId: pin.id }))}
              onRemove={async (pin) => {
                const changed = await plansApi.remove(pin.id)
                changedDocument.current = changed.documentId
                setPlan(changed)
                setStep(browsing)
              }}
              onNext={startPlacing}
              onAnother={() => startPlacing()}
            />
          )}
          {step.name === 'list' && (
            <PlanSheet label="圖釘清單" onClose={() => setStep(browsing)} heading={<h2>{step.pinIds ? `這裡有 ${step.pinIds.length} 個` : `圖上的（${marks.length}）`}</h2>}>
              {!step.pinIds && countingDifferently.length > 0 && (
                <div className="plan-kinds" role="group" aria-label="照誰看到的號碼">
                  {['', ...countingDifferently.map(viewerName)].map((name) => (
                    <button key={name} type="button" className="plan-layer plan-layer--word" aria-pressed={viewing === name} onClick={() => setViewing(name)}>
                      {name ? `${name}看到的` : '我的號碼'}
                    </button>
                  ))}
                </div>
              )}
              <PlanRows entries={entries.filter(({ pin }) => !step.pinIds || step.pinIds.includes(pin.id))} onOpen={openEntry} />
              {!step.pinIds && plan.marks.length === 0 && <p className="muted">還沒有圖釘。</p>}
              {!step.pinIds && !viewer && unplaced.length > 0 && (
                <>
                  <h2>還沒標（{unplaced.length}）</h2>
                  <ul className="plan-rows">
                    {unplaced.map((item) => (
                      <li key={itemKey(item)}>
                        <button type="button" className="plan-row" onClick={() => startPlacing(item)}>
                          <PlanMark kind={item.kind} />
                          <span className="plan-row__text">
                            <span className="plan-row__title">{item.title}</span>
                            <PlanRowDetail item={item} />
                          </span>
                          <span className="plan-row__placed plan-row__placed--go">標到圖上</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {!step.pinIds && plan.image !== 'original' && (
                <button type="button" className="button button--quiet button--small" onClick={() => setStep({ name: 'page' })}>
                  換 PDF 的另一頁
                </button>
              )}
            </PlanSheet>
          )}
          {step.name === 'place' && !step.item && step.point && (
            <PlanSheet label="這裡是什麼" heading={<h2>這裡是什麼？</h2>} closeLabel="取消" onClose={() => setStep(browsing)}>
              <PlanPicker
                caseId={caseId}
                plan={plan}
                kind={chosenKind}
                busy={busy}
                onKind={setLastKind}
                onItem={(item) => step.point && void add(step.point, item)}
                onNote={async (note) => Boolean(step.point && (await add(step.point, { kind: 'note', id: 0 }, note)))}
                onDefect={async (input) => Boolean(step.point && (await addDefect(step.point, input)))}
              />
            </PlanSheet>
          )}
          {step.name === 'place' && (step.item || !step.point) && (
            <PlacingBar title={step.item && itemName(step.item)} detail={step.item?.detail} kind={step.item?.kind} placed={step.point !== undefined} onCancel={() => setStep(browsing)} onMiddle={() => setPoint(stage.current?.middle() ?? { x: 0.5, y: 0.5 })}>
              <button type="button" className="button button--primary" disabled={busy} onClick={() => step.point && step.item && void add(step.point, step.item)}>
                標在這裡
              </button>
            </PlacingBar>
          )}
          {step.name === 'move' && (
            <PlacingBar title={`${step.pin.number} 號`} kind={step.pin.kind} placed onCancel={() => setStep({ name: 'card', pinId: step.pin.id })} onMiddle={() => {}}>
              <button
                type="button"
                className="button button--primary"
                disabled={busy}
                onClick={() => void run(() => plansApi.change(step.pin.id, { note: step.pin.note ?? '', ...step.point }), () => ({ name: 'card', pinId: step.pin.id }))}
              >
                存這個位置
              </button>
            </PlacingBar>
          )}
        </div>
      )}
    </main>
  )
}

export default DrawingPinsPage
