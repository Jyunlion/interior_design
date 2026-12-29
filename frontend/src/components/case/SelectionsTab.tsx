import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { api } from '../../api/client.ts'
import { agendaApi } from '../../api/agenda.ts'
import type { Case, CaseClientTodo, FamilyOpinion, MaterialOrder, Selection, SelectionOrders, SelectionTakeBack } from '../../api/types.ts'
import { agendaRecordPath, openedFromAgenda } from '../../lib/agendaPath.ts'
import { selectionsBoardPath } from '../../lib/boardPaths.ts'
import { selectionsMessage } from '../../lib/clientMessages.ts'
import { selectionsReminderMessage } from '../../lib/clientReminders.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import { materialPlaces, placeOfSelection, rowsOf, type MaterialPlace } from '../../lib/materialWall.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { groupsWithoutDay } from '../../lib/selectionDecisions.ts'
import { selectionNextStep, selectionReminders } from '../../lib/selectionReminders.ts'
import { furnishingsPath } from '../../lib/casePlaces.ts'
import { draftGroups, emptySelection, clientBuysAt, openItemsAt, selectionAnchor } from '../../lib/selections.ts'
import { quoteSigned, selectionPricesAnchor } from '../../lib/selectionPrices.ts'
import { missingTrades, openTrades, suggestedTrade } from '../../lib/selectionTrades.ts'
import { shareUrl } from '../../lib/share.ts'
import { showroomPath } from '../../lib/shopTag.ts'
import { spaceBackPath } from '../../lib/spacePaths.ts'
import { useTileGrid } from '../../lib/tileGrid.ts'
import { useGuardedSend } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useLoaded, type Needed } from '../../lib/useLoaded.ts'
import { useWallGrouping } from '../../lib/useWallGrouping.ts'
import { useWideScreen } from '../../lib/useWideScreen.ts'
import ActionBar from '../ActionBar.tsx'
import BoardLink from '../board/BoardLink.tsx'
import EmptySketch from '../EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../SketchTiles.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import PlanSpots from '../plan/PlanSpots.tsx'
import MaterialTile from '../selections/MaterialTile.tsx'
import MaterialWall from '../selections/MaterialWall.tsx'
import SelectionDetail from '../selections/SelectionDetail.tsx'
import SelectionForm, { type Suggest } from '../selections/SelectionForm.tsx'
import SelectionPane from '../selections/SelectionPane.tsx'
import SelectionReminders from '../selections/SelectionReminders.tsx'
import type { Run } from '../selections/SelectionTradeEditor.tsx'
import ShareActions from '../ShareActions.tsx'
import DocumentQuestions from './DocumentQuestions.tsx'
import SurfacesLink from './SurfacesLink.tsx'
import TakenBackAnswers from './TakenBackAnswers.tsx'
import UndatedSelections from './UndatedSelections.tsx'
import '../../styles/selections.css'
import '../../styles/material-wall.css'
import '../../styles/selection-swap.css'
import { casePageApi } from '../../api/casePage.ts'
import { selectionsApi } from '../../api/selections.ts'
import { errorMessage } from '../../api/request.ts'
import { recordLinkSent } from '../../lib/sentLinks.ts'

type Props = {
  caseData: Case
  onChanged?: () => void
  orders?: MaterialOrder[]
  toOrder?: SelectionOrders | null
  orderPanel?: ReactNode
  ordering?: boolean
  onOrder?: () => void
  children?: ReactNode
}

type OpenedState = { opened?: boolean; addOption?: number }

const noTrades: string[] = []
const noOrders: MaterialOrder[] = []

const sampleTiles: SketchTile[] = [
  { fill: 'conic-gradient(from 90deg at 2px 2px, #a5aaa8 25%, #8d9391 0) 0 0 / 30px 30px', name: '霧面灰磚', detail: '30×30 cm', chosen: true },
  { fill: 'conic-gradient(from 90deg at 2px 2px, #d6d8d4 25%, #f7f7f3 0) 0 0 / 40px 20px', name: '亮面白磚', detail: '20×40 cm' },
]

function SelectionsTab({ caseData, onChanged, orders = noOrders, toOrder, orderPanel, ordering = false, onOrder = () => undefined, children }: Props) {
  const caseId = caseData.id
  const [selections, setSelections] = useState<Selection[]>([])
  const [phase, setPhase] = useState<Needed['phase']>('loading')
  const [error, setError] = useState('')
  const [linkToken, setLinkToken] = useState('')
  const [takeBacks, setTakeBacks] = useState<SelectionTakeBack[]>([])
  const [family, setFamily] = useState<FamilyOpinion[]>([])
  const [waiting, setWaiting] = useState<CaseClientTodo | null | undefined>(undefined)
  const [saved, setSaved] = useState<{ id: number; text: string } | null>(null)
  const scheduleInfo = useLoaded(`schedule:${caseId}`, () => casePageApi.listCaseSchedule(caseId).then(openTrades))
  const scheduled = scheduleInfo.value ?? noTrades
  const [params] = useSearchParams()
  const { pathname, hash, state } = useLocation()
  const { opened: openedHere = false, addOption = 0 } = (state ?? {}) as OpenedState
  const navigate = useNavigate()
  const wide = useWideScreen()
  const grid = useRef<HTMLDivElement>(null)

  const { load: loadSelections } = useFreshLoad(
    caseId,
    () => casePageApi.listSelections(caseId),
    (result) => {
      setSelections(result)
      setPhase('ready')
    },
    (failure) => {
      setPhase((current) => (current === 'ready' ? current : 'failed'))
      setError(errorMessage(failure))
    },
  )
  const { load: loadTakeBacks } = useFreshLoad(caseId, () => casePageApi.listSelectionTakeBacks(caseId), setTakeBacks, () => setTakeBacks([]))
  const { load: loadFamily } = useFreshLoad(caseId, () => casePageApi.listFamilyOpinions(caseId), (opinions) => setFamily(opinions.filter(({ selectionId }) => selectionId)), () => setFamily([]))
  const { load: loadWaiting, changed: waitingChanged } = useFreshLoad(
    caseId,
    () => api.clientTodos(caseId),
    (todos) => setWaiting(todos.find((todo) => todo.kind === 'selections') ?? null),
    () => setWaiting(null),
  )

  function load() {
    void loadSelections()
    void loadTakeBacks()
    void loadFamily()
    void loadWaiting()
  }

  function reload() {
    setPhase('loading')
    load()
  }

  const run: Run = async (action) => {
    setError('')
    try {
      await action()
      load()
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const today = todayInTaipei()
  const { by, groups, change } = useWallGrouping(materialPlaces(selections, orders))
  const places = groups.flatMap((group) => group.places)
  const adding = params.get('add')
  const clientItemId = Number(params.get('clientItem')) || undefined
  const linkedId = selections.find(({ id }) => hash === `#${selectionAnchor(id)}`)?.id ?? 0
  const place = adding === null ? placeOfSelection(places, Number(params.get('open')) || linkedId) : undefined
  const at = place ? places.indexOf(place) : -1
  const paneOpen = place !== undefined || adding !== null
  const space = spaceBackPath(params, caseId)
  const origin = openedHere ? undefined : openedFromAgenda(params) ? { label: '會議記錄', to: agendaRecordPath(caseId) } : space ? { label: params.get('space') ?? '', to: space } : undefined

  const waitingGroups = draftGroups(selections)
  const undated = groupsWithoutDay(waitingGroups)
  const untraded = missingTrades(selections, scheduled)
  const missing = selections.flatMap((selection) => {
    const trade = untraded.get(selection.id)
    return trade ? [{ selection, trade }] : []
  })
  const removed = takeBacks.filter((entry) => entry.selectionId === null)
  const suggest: Suggest = (where) => suggestedTrade(where, selections, scheduled)
  const tradeNeeds: Needed[] = [{ phase, reload }, scheduleInfo]
  const taxRate = caseData.summary?.taxRate ?? 0
  const { unsignedQuote } = caseData
  const signed = quoteSigned(caseData.summary)
  const atPrices = hash === `#${selectionPricesAnchor}`
  const reminders = selectionReminders({ selections, orders, toOrder: toOrder?.toOrder ?? [], waiting, missing, summary: caseData.summary, beforeSigning: !signed }, today)
  const nextStep = selectionNextStep(reminders, orders, today)
  const main = linkToken || ordering ? null : nextStep
  const toRemind = reminders.find((reminder) => reminder.kind === 'waiting')?.todo

  function address(extra: Record<string, string>, anchor = '') {
    const next = new URLSearchParams(params)
    next.delete('open')
    next.delete('add')
    next.delete('item')
    next.delete('trade')
    next.delete('clientItem')
    Object.entries(extra).forEach(([key, value]) => next.set(key, value))
    return { pathname, search: `?${next}`, hash: anchor }
  }

  const paneState = (more: OpenedState = {}) => ({ ...(state as object | null), overview: undefined, viewedPhoto: undefined, addOption: undefined, opened: paneOpen ? openedHere : true, ...more })

  const show = (extra: Record<string, string>, more?: OpenedState) => void navigate(address(extra), { replace: paneOpen, state: paneState(more) })

  function close() {
    if (openedHere) {
      void navigate(-1)
      return
    }
    void navigate(address({}), { replace: true, state: paneState({ opened: undefined }) })
  }

  const keepPlace = useTileGrid({ grid, opened: place?.id ?? null, enabled: wide, onClose: close })

  const savedPlace = saved ? placeOfSelection(places, saved.id) : undefined
  const savedTile = savedPlace && savedPlace !== place ? savedPlace.id : 0
  const savedId = saved?.id ?? 0
  useEffect(() => {
    const element = savedTile ? grid.current?.querySelector<HTMLElement>(`[data-tile="${savedTile}"]`) : document.getElementById(selectionAnchor(savedId))
    return element ? revealWhenSettled(element) : undefined
  }, [saved, savedTile, savedId])

  const lastOpened = useRef(0)
  const openedId = place?.id ?? 0
  useEffect(() => {
    if (openedId === 0 && lastOpened.current > 0) {
      grid.current?.querySelector(`[data-tile="${lastOpened.current}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' })
    }
    lastOpened.current = openedId
  }, [openedId])

  function openPlace({ id }: MaterialPlace) {
    show({ open: String(id) })
  }

  function addOptionTo(selection: Selection) {
    show({ open: String(selection.id) }, { addOption: Date.now() })
  }

  function jump(anchor: string) {
    if (!wide && paneOpen) {
      void navigate(address({}), { replace: true, state: paneState({ opened: undefined }) })
    }
    const element = document.getElementById(anchor)
    if (element) {
      revealWhenSettled(element)
    }
  }

  function optionDeleted({ id }: Selection) {
    if (place && !rowsOf(place).some((row) => row.id !== id)) {
      leaveQuietly(() => void navigate(address({}), { replace: true, state: paneState({ opened: undefined }) }))
    } else if (place && id === (Number(params.get('open')) || linkedId)) {
      const [other] = rowsOf(place).filter((row) => row.id !== id)
      leaveQuietly(() => void navigate(address({ open: String(other.id) }), { replace: true, state: paneState() }))
    }
  }

  async function choose(selection: Selection, chosen: boolean) {
    setSaved(null)
    if (await run(() => agendaApi.choose(selection.id, chosen))) {
      setSaved({ id: selection.id, text: chosen ? '已記成當面選定' : '已改回待確認' })
    }
  }

  async function recordReminder() {
    try {
      const reminder = await api.recordSelectionsReminder(caseId)
      setWaiting((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt ?? undefined, remindCount: reminder.remindCount })
      waitingChanged()
      setError('')
      onChanged?.()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const askClient = useGuardedSend(async () => {
    try {
      setLinkToken((await selectionsApi.selectionsLink(caseId)).token)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  const turnTo = (other?: MaterialPlace) => other && { title: other.title, go: () => openPlace(other) }
  const addedId = useRef(0)

  return (
    <PlanSpots caseId={caseId}>
      <div className={`selections-desk${paneOpen && wide ? ' selections-desk--opened' : ''}`}>
        <section className="selections-desk__wall stack" aria-label="選材">
          <ErrorText message={paneOpen ? '' : error} reveal />
          <DocumentQuestions caseId={caseId} clientName={caseData.clientName} kind="selections" onChanged={onChanged} />
          {phase === 'ready' && (
            <SelectionReminders
              key={atPrices ? selectionPricesAnchor : 'all'}
              opened={atPrices}
              signed={signed}
              caseData={caseData}
              selections={selections}
              reminders={reminders}
              run={run}
              unsignedQuote={unsignedQuote !== undefined}
              onAddOption={addOptionTo}
              onOpen={({ id }) => show({ open: String(id) })}
              onSetTrade={({ selection, trade }) => void run(() => selectionsApi.setSelectionTrade(selection.id, { trade }))}
              onOrder={onOrder}
              onAsk={() => askClient()}
              onReminded={() => void recordReminder()}
              onJump={jump}
            />
          )}
          {linkToken && (
            <ShareActions
              reveal
              token={linkToken}
              title="選材確認連結"
              message={selectionsMessage(caseData, waitingGroups.map(({ options: [{ location, item, decision }] }) => ({ location, item, by: decision?.by ?? '' })))}
              onShared={() => void run(() => recordLinkSent(linkToken))}
              onClose={() => setLinkToken('')}
              extra={<UndatedSelections groups={undated} onSet={(day) => run(() => Promise.all(undated.map((group) => selectionsApi.setSelectionDecideBy(group.options[0].id, day))))} />}
            />
          )}
          {orderPanel}
          {phase === 'ready' && selections.length === 0 && adding === null && <EmptySketch title="還沒有選材"><SketchTiles title="主浴 壁磚，業主二選一" tiles={sampleTiles} /></EmptySketch>}
          {phase === 'ready' && !caseData.archivedAt && (
            <Link className="group__link measure-link" to={showroomPath(caseId)}>
              <span className="group__main">
                <span className="group__title">今天去挑</span>
                <span className="muted">逛建材行一項一項拍，型號、價格記在照片旁</span>
              </span>
              <span aria-hidden="true">›</span>
            </Link>
          )}
          {places.length > 0 && (
            <MaterialWall
              grid={grid}
              by={by}
              groups={groups}
              board={selections.some(({ photoIds }) => photoIds.length > 0) && <BoardLink to={selectionsBoardPath(caseId)} />}
              onGroup={change}
              renderTile={(tile) => (
                <MaterialTile
                  key={tile.key}
                  place={tile}
                  to={address({ open: String(tile.id) })}
                  linkState={paneState()}
                  replace={paneOpen}
                  opened={tile === place}
                  withSpace={by === 'trade'}
                  saved={savedTile === tile.id ? (saved?.text ?? '') : ''}
                  onAddOption={() => addOptionTo(tile.current[0])}
                  onOpen={() => !paneOpen && keepPlace(tile.id)}
                  onPhotoAdded={() => {
                    setSaved({ id: tile.current[0].id, text: '照片已加上' })
                    void run(() => Promise.resolve())
                  }}
                />
              )}
            />
          )}
          <SurfacesLink caseId={caseId} />
          <Link className="group__link measure-link" to={furnishingsPath(caseId, 'selections')}>
            <span className="group__main">
              <span className="group__title">軟裝採購</span>
              <span className="muted">家具、燈飾、布品，誰買、哪天擺場</span>
            </span>
            <span aria-hidden="true">›</span>
          </Link>
          {removed.length > 0 && (
            <section className="stack">
              <h3>選項已刪除，業主收回過的回覆</h3>
              <TakenBackAnswers takeBacks={removed} titled />
            </section>
          )}
          {children}
        </section>
        {place && (
          <SelectionPane title={place.title} beside={wide} origin={origin} place={{ position: `${at + 1}／${places.length}`, previous: turnTo(places[at - 1]), next: turnTo(places[at + 1]) }} onClose={close}>
            <ErrorText message={error} reveal />
            <SelectionDetail
              place={place}
              caseData={caseData}
              linkedId={linkedId}
              addAsked={addOption}
              missingTrade={untraded}
              takeBacks={takeBacks.filter(({ selectionId }) => rowsOf(place).some(({ id }) => id === selectionId))}
              family={family}
              crewSupplied={(toOrder?.crewSupplied ?? []).map(({ selectionId }) => selectionId)}
              saved={saved}
              taxRate={taxRate}
              signed={signed}
              scheduled={scheduled}
              suggest={suggest}
              tradeNeeds={tradeNeeds}
              run={run}
              onSaved={(id, text) => setSaved(text ? { id, text } : null)}
              onChoose={(selection, chosen) => void choose(selection, chosen)}
              onDeleted={optionDeleted}
              onAdded={(id) => setSaved({ id, text: '已加入' })}
              onJump={jump}
            />
          </SelectionPane>
        )}
        {adding !== null && (
          <SelectionPane title="新增選材" beside={wide} origin={origin} onClose={close}>
            <ErrorText message={error} reveal />
            <SelectionForm
              key={adding}
              caseId={caseId}
              initial={{ ...emptySelection, location: adding, item: params.get('item') ?? '', trade: params.get('trade') ?? '' }}
              taxRate={taxRate}
              signed={signed}
              openItems={(location) => openItemsAt(selections, location)}
              clientBuys={(at) => clientItemId !== undefined || clientBuysAt(selections, at)}
              submitLabel="加入選材"
              setsDeadline
              scheduled={scheduled}
              suggest={suggest}
              tradeNeeds={tradeNeeds}
              onCancel={close}
              onSubmit={(filled) =>
                run(async () => {
                  addedId.current = (await selectionsApi.createSelection(caseId, { ...filled, clientItemId })).id
                })
              }
              onDone={() => {
                close()
                setSaved({ id: addedId.current, text: '已加入' })
              }}
            />
          </SelectionPane>
        )}
      </div>
      {adding === null && (
        <ActionBar>
          <button
            type="button"
            className={`button ${main === 'add' ? 'button--primary' : 'button--secondary'}`}
            onClick={() => {
              setSaved(null)
              show({ add: '' })
            }}
          >
            新增選材
          </button>
          {main === 'ask' && (
            <button type="button" className="button button--primary" onClick={() => askClient()}>
              請業主選
            </button>
          )}
          {main === 'remind' && toRemind && (
            <LineShareLink className="button button--line" message={selectionsReminderMessage(caseData, toRemind.count ?? 0, shareUrl(toRemind.token ?? ''), toRemind.decisions)} onShared={() => void recordReminder()}>
              LINE 提醒業主
            </LineShareLink>
          )}
          {main === 'order' && (
            <button type="button" className="button button--primary" onClick={onOrder}>
              一次下訂
            </button>
          )}
        </ActionBar>
      )}
    </PlanSpots>
  )
}

export default SelectionsTab
