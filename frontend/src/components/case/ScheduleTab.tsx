import MoneyField from '../MoneyField.tsx'
import { type CSSProperties, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react'
import { telHref } from '../../lib/contactLinks.ts'
import { rememberCall } from '../../lib/phoneCalls.ts'
import PhoneConfirm from '../phone/PhoneConfirm.tsx'
import PhoneAgreements from '../phone/PhoneAgreements.tsx'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { crewShiftApi } from '../../api/crewShift.ts'
import { leftoverVisitsApi } from '../../api/leftoverVisits.ts'
import { rememberDatesTold } from '../../api/crewWeek.ts'
import type { CaseCrewAssignment, Case, CrewReadiness, Crew, CrewAssignment, CrewAssignmentInput, CrewDates, CrewContact, CrewDrawingNames, CrewMessageItem, CrewPhotoItem, CrewSelectionCount, CrewExtraAsk, CrewWorkOrder, PhotoList, WorkCalendar, WorkStandardList } from '../../api/types.ts'
import {
  conflictNotice,
  contactPatch,
  contactForPayee,
  contactsByTrade,
  crewAutofill,
  crewOptions,
  directoryCrews,
  knownTrades,
  mergeCrews,
  rescheduleConflictNotice,
  unlistedCrews,
} from '../../lib/crews.ts'
import { agreedPayMessage, designerPayAckLine, designerPayLine, payTermsOf, payUnconfirmed, payUnset } from '../../lib/crewPay.ts'
import { changesSeenText, type CrewNews, crewNewsMessage, crewNewsTitle, datesUnseen, newsAfterSaving, unseenChangeText } from '../../lib/crewChanges.ts'
import { crewDatesSeenLabel, sameDates } from '../../lib/crewDateChange.ts'
import { canShiftLater, endWithSameLength, runsInto, type ShiftTarget } from '../../lib/crewShift.ts'
import { shiftNoticesFailed, unfinishedNotices } from '../../lib/shiftNotices.ts'
import { DraftBatches, DraftSheet } from '../schedule/lazyDraft.ts'
import { ShiftSheet } from '../schedule/lazyShift.ts'
import SiteReminders from '../schedule/SiteReminders.tsx'
import VisitHead from '../schedule/VisitHead.tsx'
import type { ShiftStart } from '../schedule/ShiftSheet.tsx'
import { formatShortDateTime, parseMoney, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import { crewOptionText } from '../../lib/crewRecord.ts'
import { crewReviewState } from '../../lib/crewDoneReview.ts'
import { crewRename } from '../../lib/crewReplacement.ts'
import { crewFold, saysAsked } from '../../lib/crewFold.ts'
import { crewDeleteConsequence } from '../../lib/crewDeletion.ts'
import { maxClaimAmount } from '../../lib/crewClaims.ts'
import { maxDayRate } from '../../lib/crewLabor.ts'
import { crewPayExpense } from '../../lib/crewPayExpense.ts'
import { listedPhotoNames, photoListAnchor } from '../../lib/photoLists.ts'
import { linesForTrade } from '../../lib/tradeLists.ts'
import { maxStandards } from '../../lib/workStandards.ts'
import { openedLabel, sendPhase } from '../../lib/linkOpens.ts'
import { crewMessage, rescheduleReply } from '../../lib/schedule.ts'
import { revealHeading, revealWhenSettled } from '../../lib/reveal.ts'
import { workableDates } from '../../lib/crewReschedule.ts'
import { crewCalendar, nextWorkingDay, offDaysText, rangeOffDaysText, shiftedEntryText, workingDaysHint } from '../../lib/workCalendar.ts'
import { shareUrl } from '../../lib/share.ts'
import { waitsForPhoneConfirm } from '../../lib/phoneConfirm.ts'
import { standInPath } from '../../lib/standInPath.ts'
import { siteOverlapText } from '../../lib/siteOverlap.ts'
import { crewMark } from '../../lib/crewMark.ts'
import { cardsStayOpen, sharedNotesOf, withoutSharedAsk, type SharedNotes } from '../../lib/sharedNotes.ts'
import { siteReminders } from '../../lib/siteReminders.ts'
import { dayOfVisit, emptyDaysBefore, restReason, tapeTicks, visitGroup, visitGroups, visitTape, type VisitGroup } from '../../lib/siteVisits.ts'
import { pendingWorkOrders, workOrderMessage } from '../../lib/workOrders.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import CrewPayQuickEdit from '../CrewPayQuickEdit.tsx'
import ActionBar from '../ActionBar.tsx'
import ScheduleSketch from '../schedule/ScheduleSketch.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import ExtrasInPay from '../ExtrasInPay.tsx'
import { extraLines, extrasToSave, extrasUndecided, payWithExtras, type ExtraChoices } from '../../lib/crewExtras.ts'
import NextTradeNotify from '../NextTradeNotify.tsx'
import OpenedForm from '../OpenedForm.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { useGuardedSend } from '../../lib/unsavedEdits.ts'
import ShareActions from '../ShareActions.tsx'
import UnsavedEdits from '../UnsavedEdits.tsx'
import UnfinishedWork from '../UnfinishedWork.tsx'
import ClientAppointments from './ClientAppointments.tsx'
import CaseCrewIssues from './CaseCrewIssues.tsx'
import { reworksAsOf } from '../../lib/crewIssues.ts'
import CalledOffVisits from './CalledOffVisits.tsx'
import CrewHandoffReview from './CrewHandoffReview.tsx'
import ConstructionScope from './ConstructionScope.tsx'
import CrewGlance from '../crews/CrewGlance.tsx'
import CrewDoneReview from './CrewDoneReview.tsx'
import CrewWorkOrders from './CrewWorkOrders.tsx'
import CrewPhotoChecklist from './CrewPhotoChecklist.tsx'
import PhotoListField from './PhotoListField.tsx'
import StandardsField from './StandardsField.tsx'
import { useTradeChoice } from './tradeChoice.ts'
import { usePhotoChoice } from './photoChoice.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import { useLoaded, type Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import CrewReadinessGaps from './CrewReadinessGaps.tsx'
import { SentAlong } from './lazySentAlong.ts'
import VisitRest from './VisitRest.tsx'
import CrewRosterCopy from './CrewRosterCopy.tsx'
import { SiteKeys } from '../keys/lazySiteKeys.ts'
import { MoveInCard } from './lazyMoveIn.ts'
import { CrewLaborDays, VisitRecords } from './lazyVisitRecords.ts'
import '../../styles/crew-card.css'
import '../../styles/visits.css'
import { assignmentInsuranceWarning, uninsuredCrewNames } from '../../lib/crewInsurance.ts'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useAgreedPay } from '../../lib/useAgreedPay.ts'
import { useBookingConflicts } from '../../lib/useBookingConflicts.ts'
import { useVisitClashes } from '../../lib/useVisitClashes.ts'
import { type Clash, clashesOf, clashSites, daysText } from '../../lib/scheduleBoard.ts'
import ClashLines from '../schedule/ClashLines.tsx'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import LookupNote from '../LookupNote.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { visitsApi } from '../../api/visits.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay, formatDayRange } from '../../lib/dateText.ts'
import { type VisitEdit, crewPayAnchor, scheduleAnchor } from '../../lib/casePlaces.ts'
import { withoutCrewGap, withoutDrawingUpdates, withoutRepeatedGaps, nothingMissingText } from '../../lib/readinessGaps.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'
import { beforeSigning } from '../../lib/attention.ts'
import { useAskedVisit } from '../../lib/useAskedVisit.ts'

async function saveWith<T>(run: RunAction, action: () => Promise<T>): Promise<{ ok: boolean; value?: T }> {
  const box: { value?: T } = {}
  const ok = await run(async () => {
    box.value = await action()
  })
  return { ok, value: box.value }
}

function crewWho(assignment: Pick<CrewAssignment, 'crewName' | 'trade'>): string {
  return assignment.crewName || `${assignment.trade}師傅`
}

function emptyInput(calendar?: WorkCalendar): CrewAssignmentInput {
  return { trade: '', crewName: '', crewPhone: '', startsOn: nextWorkingDay(calendar, todayInTaipei()), endsOn: '', note: '', agreedPay: null, dayRate: null, sundayWork: false }
}

const notedEmptyDays = 3

const noContacts: CrewContact[] = []
const noPhotoLists: PhotoList[] = []
const noStandards: WorkStandardList[] = []

function ScheduleTab({ caseData, onChanged, onTodosAdded }: { caseData: Case; onChanged?: () => void; onTodosAdded?: () => void }) {
  const [assignments, setAssignments] = useState<CaseCrewAssignment[] | null>(null)
  const [pastCrews, setPastCrews] = useState<Crew[]>([])
  const [scheduleFailed, setScheduleFailed] = useState(false)
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState<string[]>([])
  const contactsInfo = useLoaded(`contacts:${caseData.id}`, casePageApi.listCrewContacts)
  const contacts = contactsInfo.value ?? noContacts
  const contactsReady = contactsInfo.phase !== 'loading'
  const photoListsInfo = useLoaded('photo-lists', casePageApi.listPhotoLists)
  const photoLists = photoListsInfo.value ?? noPhotoLists
  const standardsInfo = useLoaded('work-standards', casePageApi.listWorkStandards)
  const workStandards = standardsInfo.value ?? noStandards
  const [added, setAdded] = useState<CrewContact | null>(null)
  const [created, setCreated] = useState<CrewAssignment | null>(null)
  const [shifting, setShifting] = useState<ShiftStart | null>(null)
  const untold = useLoaded(`shift-notices:${caseData.id}`, () => crewShiftApi.notices(caseData.id))
  const shiftOpener = useRef<HTMLElement | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [newDraft, setNewDraft] = useState('')
  const findOpen = useLinkOpens(caseData.id)
  const leftovers = useLoaded(`leftover-visits:${caseData.id}`, () => leftoverVisitsApi.list(caseData.id))
  const calledOff = leftovers.value?.calledOff ?? []
  const [justCalledOff, setJustCalledOff] = useState(0)
  const movedDown = justCalledOff !== 0 && !assignments?.some(({ id }) => id === justCalledOff)
  useEffect(() => {
    const target = movedDown ? document.getElementById(scheduleAnchor(justCalledOff)) : null
    return target ? revealWhenSettled(target) : undefined
  }, [movedDown, justCalledOff])
  const [params, setParams] = useSearchParams()
  const orderCrew = params.get('orderCrew') ?? ''
  const orderTrade = params.get('orderTrade') ?? ''

  const { load: loadAssignments } = useFreshLoad(caseData.id, () => casePageApi.listCaseSchedule(caseData.id), setAssignments, (failure) => {
    setScheduleFailed(true)
    setError(errorMessage(failure))
  })

  const loadNames = useCallback(() => {
    casePageApi
      .listCrews()
      .then(setPastCrews)
      .catch(() => setPastCrews([]))
    casePageApi
      .listCrewNameDismissals()
      .then((names) => setDismissed((current) => [...new Set([...names, ...current])]))
      .catch(() => undefined)
  }, [])

  useEffect(loadNames, [loadNames])
  useEffect(() => void SiteKeys.preload(), [])

  function load() {
    void loadAssignments()
    leftovers.reload()
    loadNames()
  }

  function reloadSchedule() {
    setScheduleFailed(false)
    load()
  }

  const scheduleNeed: Needed = { phase: assignments ? 'ready' : scheduleFailed ? 'failed' : 'loading', reload: reloadSchedule }
  const formNeeds = [scheduleNeed, contactsInfo, photoListsInfo, standardsInfo]

  function refresh() {
    load()
    contactsInfo.reload()
  }

  const orderVisit = orderCrew && contactsReady ? assignments?.find((visit) => sameTrade(visit.trade, orderTrade) && crewRename(contacts, orderCrew, visit.crewName) !== 'unknown') : undefined
  const orderVisitId = orderVisit?.id
  const { hash, key: arrival } = useLocation()
  const booking = useAskedVisit()
  const asksToAdd = params.get('add') === 'crew'
  const [adding, setAdding] = useState(false)
  const [addArrival, setAddArrival] = useState('')
  const [addingOn, setAddingOn] = useState('')
  const [addingUntil, setAddingUntil] = useState('')
  const [dismissedStart, setDismissedStart] = useState('')
  if (asksToAdd && addArrival !== arrival) {
    setAddArrival(arrival)
    setAddingOn(params.get('on') ?? '')
    setAddingUntil(params.get('until') ?? '')
    setAdding(true)
  }
  useEffect(() => {
    if (asksToAdd) {
      setParams((current) => new URLSearchParams([...current].filter(([name]) => !['add', 'on', 'until'].includes(name))), { replace: true })
    }
  }, [asksToAdd, setParams])
  const loaded = assignments !== null
  const [settledBefore, setSettledBefore] = useState<number[] | null>(null)
  const [finishedChoice, setFinishedChoice] = useState<OpenChoice | null>(null)
  useEffect(() => {
    const target = loaded && /^#(schedule|crew-pay)-/.test(hash) ? document.getElementById(hash.slice(1)) : null
    if (target) {
      return revealWhenSettled(target)
    }
  }, [loaded, hash])

  useEffect(() => {
    const target = orderVisitId ? document.getElementById(scheduleAnchor(orderVisitId)) : null
    return target ? revealWhenSettled(target) : undefined
  }, [orderVisitId])

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError('')
    try {
      await action()
      refresh()
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  function callOff(visitId: number) {
    void run(async () => {
      leftovers.set(await leftoverVisitsApi.callOff(caseData.id, [visitId]))
      setJustCalledOff(visitId)
    })
  }

  function openShift(start: ShiftStart, opener: HTMLElement) {
    shiftOpener.current = opener
    setShifting(start)
  }

  function closeShift() {
    setShifting(null)
  }

  function datesShifted() {
    refresh()
    untold.reload()
    onChanged?.()
  }

  const startWith = orderCrew && orderCrew !== dismissedStart && assignments && contactsReady && !orderVisit ? { trade: orderTrade, crewName: orderCrew, crewPhone: contacts.find((contact) => contact.name === orderCrew)?.phone ?? '' } : undefined
  const today = todayInTaipei()
  const clashes = useVisitClashes(assignments ?? [], today)
  const readiness = withoutRepeatedGaps(caseData.summary?.crewReadiness ?? [])
  const nothingMissing = nothingMissingText(caseData, assignments ?? [], today)
  const crews = mergeCrews(directoryCrews(contacts), pastCrews)
  const unlisted = assignments ? unlistedCrews(assignments, contacts, dismissed) : []

  const leading = assignments && leadingCrew(assignments, today)
  const placed = (assignments ?? []).map((assignment) => {
    const waits = readiness.find((crew) => crew.assignmentId === assignment.id)
    const settled = crewFold(assignment, assignments ?? [], today, waits)?.kind === 'done'
    return { assignment, waits, settled }
  })
  if (assignments && settledBefore === null) {
    setSettledBefore(placed.filter(({ settled }) => settled).map(({ assignment }) => assignment.id))
  }
  const grouped = placed.map((visit) => ({ ...visit, group: visitGroup(visit.assignment, caseData.workCalendar, today, visit.settled && (settledBefore ?? []).includes(visit.assignment.id)) }))
  const inGroup = (group: VisitGroup) => grouped.filter((visit) => visit.group === group).map(({ assignment }) => assignment)
  const finished = inGroup('finished')
  const arrivedAt = `${arrival}${hash}`
  const linkedFinished = finished.some(({ id }) => linksToVisit(hash, id) || id === orderVisitId)
  const showsFinished = linkedFinished && finishedChoice?.visit !== arrivedAt ? true : (finishedChoice?.open ?? false)
  const reminders = siteReminders({ caseData, visits: assignments ?? [], notices: unfinishedNotices(untold.value), unlisted, today })
  const othersUninsured = uninsuredCrewNames(assignments ?? [], today).length > 1
  const showsForm = adding || startWith !== undefined
  const canDraft = assignments !== null && !caseData.acceptedAt && Boolean(caseData.unscheduledTrades?.length)
  const draftFirst = canDraft && assignments.length === 0

  function startAdding() {
    setCreated(null)
    setAddingOn('')
    setAddingUntil('')
    setAdding(true)
  }

  function stopAdding() {
    setAdding(false)
    setDismissedStart(orderCrew)
  }

  function contactAdded(contact: CrewContact) {
    setAdded(contact)
    refresh()
  }

  function nameDismissed(name: string) {
    setDismissed((current) => [...current, name])
  }

  return (
    <section className="stack">
      <h2 className="visually-hidden">工班排程</h2>
      {untold.phase === 'failed' && <LoadRetryNotice text={shiftNoticesFailed} onRetry={untold.reload} />}
      <SiteReminders
        caseData={caseData}
        assignments={assignments}
        reminders={reminders}
        today={today}
        run={run}
        onChanged={onChanged}
        onOpenShift={(notice, opener) => openShift({ notice }, opener)}
        onContactAdded={contactAdded}
        onNameDismissed={nameDismissed}
      />
      <ErrorText message={error} reveal />
      {showsForm && (
        <OpenedForm key={startWith ? `order-${startWith.crewPhone}` : `add-${addingOn}-${addingUntil}`} label="排工班">
          {startWith && <p className="notice">先把{orderCrew}排進日期，存好就會接著做發包單。</p>}
          <AssignmentForm
            startWith={startWith ?? (addingOn ? { startsOn: addingOn, endsOn: addingUntil } : undefined)}
            caseId={caseData.id}
            calendar={caseData.workCalendar}
            crews={crews}
            contacts={contacts}
            photoLists={photoLists}
            workStandards={workStandards}
            listedElsewhere={listedPhotoNames(assignments ?? [])}
            siteVisits={assignments ?? []}
            needs={formNeeds}
            submitLabel="加入排程"
            onClose={stopAdding}
            closeLabel={created ? '完成' : '取消'}
            onSubmit={async (input) => {
              const result = await saveWith(run, () => visitsApi.createCrewAssignment(caseData.id, input))
              setCreated(result.value ?? null)
              return result.ok
            }}
          />
        </OpenedForm>
      )}
      {created && (
        <p className="notice notice--action" role="status">
          <span>
            已加入 {created.trade}
            {created.crewName && `・${created.crewName}`}
          </span>
          <button type="button" className="button button--quiet button--small" onClick={() => revealHeading(document.getElementById(scheduleAnchor(created.id)))}>
            看這筆 ›
          </button>
        </p>
      )}
      {added && (
        <p className="notice notice--action" role="status">
          <span>已把{added.name}加入師傅通訊錄</span>
          <Link className="button button--quiet button--small" to={`/crews/${added.id}`}>
            看資料 ›
          </Link>
        </p>
      )}
      {assignments?.length === 0 && !showsForm && calledOff.length === 0 && <ScheduleSketch />}
      {assignments?.some(({ draftKey }) => draftKey) && (
        <Suspense fallback={null}>
          <DraftBatches caseId={caseData.id} visits={assignments} justCreated={newDraft} onRemoved={datesShifted} />
        </Suspense>
      )}
      <ul className="visits">
        {visitGroups.flatMap((group) => {
          const visits = grouped.filter((visit) => visit.group === group)
          const { shared, lines } = sharedNotesOf(visits.map((visit) => ({ ...visit, unseen: unseenOf(visit.assignment, visit.waits) })), today, cardsStayOpen(assignments ?? []))
          const head = <VisitHead key={group} group={group} visits={visits.map(({ assignment }) => assignment)} today={today} restReason={visits.length > 0 ? restReason(visits[0].assignment, caseData.workCalendar, today) : ''} open={showsFinished} onToggle={() => setFinishedChoice({ visit: arrivedAt, open: !showsFinished })} idle={assignments !== null && grouped.length > finished.length && inGroup('resting').length === 0} />
          const issues = group === 'resting' && (
            <li key="issues" className="visits__issues">
              <CaseCrewIssues caseId={caseData.id} caseName={caseData.name} visitsAsOf={reworksAsOf(assignments ?? [])} onFixChanged={load} onChanged={onChanged} onTodosAdded={onTodosAdded} />
            </li>
          )
          return [
            head,
            lines.length > 0 && (group !== 'finished' || showsFinished) && (
              <li key={`shared-${group}`} className="visits__shared">
                {lines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </li>
            ),
            ...visits.flatMap(({ assignment, waits }, index) => {
              const emptyDays = group === 'coming' ? emptyDaysBefore(assignment, [...inGroup('now'), ...inGroup('resting'), ...inGroup('coming').slice(0, index)], caseData.workCalendar, today) : 0
              return [
                emptyDays >= notedEmptyDays && (
                  <li key={`empty-${assignment.id}`} className="visits__empty">
                    空 {emptyDays} 個工作天
                  </li>
                ),
                <UnsavedEdits key={orderVisitId === assignment.id ? `order-${assignment.id}` : assignment.id}>
                  <AssignmentRow
                    assignment={assignment}
                    group={group}
                    hidden={group === 'finished' && !showsFinished}
                    knownCrews={crews}
                    contacts={contacts}
                    photoLists={photoLists}
                    workStandards={workStandards}
                    listedElsewhere={listedPhotoNames(assignments ?? [], assignment.id)}
                    formNeeds={formNeeds}
                    past={assignment.endsOn < today}
                    run={run}
                    findOpen={findOpen}
                    calendar={caseData.workCalendar}
                    caseData={caseData}
                    readiness={withoutSharedAsk(waits, shared)}
                    shared={shared}
                    othersUninsured={othersUninsured}
                    crews={assignments ?? []}
                    today={today}
                    clashes={clashesOf(clashes, assignment.id)}
                    leads={assignment.id === leading}
                    justAdded={created?.id === assignment.id}
                    startOrder={orderVisitId === assignment.id}
                    onReminded={onChanged}
                    onShift={openShift}
                    onCallOff={callOff}
                  />
                </UnsavedEdits>,
              ]
            }),
            issues,
          ]
        })}
      </ul>
      {leftovers.phase === 'failed' && <LoadRetryNotice text="不用再進場的師傅沒載入。" onRetry={leftovers.reload} />}
      <CalledOffVisits caseId={caseData.id} visits={calledOff} onChanged={leftovers.set} onBroughtBack={datesShifted} />
      {nothingMissing && <p className="hint">{nothingMissing}</p>}
      {assignments && (
        <Suspense fallback={null}>
          <SiteKeys caseData={caseData} visits={assignments} contacts={contacts} onChanged={onChanged} />
        </Suspense>
      )}
      {caseData.stage?.phase === 'finished' && <ConstructionScope caseData={caseData} run={run} />}
      {!beforeSigning(caseData) && <ClientAppointments key={booking.arrival} caseData={caseData} asked={booking.visit} onChanged={onChanged} />}
      {assignments && !caseData.acceptedAt && !caseData.archivedAt && (
        <Suspense fallback={null}>
          <MoveInCard caseData={caseData} assignments={assignments} />
        </Suspense>
      )}
      {assignments && <CrewRosterCopy caseData={caseData} assignments={assignments} today={today} />}
      {!showsForm && (
        <ActionBar>
          {canDraft && (
            <button
              type="button"
              className={`button button--${draftFirst ? 'primary' : 'secondary'}`}
              onClick={(event) => {
                shiftOpener.current = event.currentTarget
                setDrafting(true)
              }}
            >
              依報價排初稿
            </button>
          )}
          <button type="button" className={`button button--${draftFirst ? 'secondary' : 'primary'}`} onClick={startAdding}>
            排工班
          </button>
        </ActionBar>
      )}
      {drafting && assignments && (
        <Suspense fallback={null}>
          <DraftSheet
            caseData={caseData}
            visits={assignments}
            contacts={contacts}
            saved={{ photoLists, workStandards, listedElsewhere: listedPhotoNames(assignments) }}
            needs={formNeeds}
            today={today}
            opener={shiftOpener}
            onCreated={({ key }) => {
              setNewDraft(key)
              setDrafting(false)
              datesShifted()
            }}
            onClose={() => setDrafting(false)}
          />
        </Suspense>
      )}
      {shifting && (
        <Suspense fallback={null}>
          <ShiftSheet start={shifting} today={today} opener={shiftOpener} onChanged={datesShifted} onTold={untold.reload} onClose={closeShift} />
        </Suspense>
      )}
    </section>
  )
}

function leadingCrew(assignments: CaseCrewAssignment[], today: string): number | undefined {
  const coming = assignments.filter((assignment) => assignment.doneAt === null && assignment.endsOn >= today)
  return (coming.find((assignment) => unseenChangeText(assignment) !== '') ?? coming[0])?.id
}

function unseenOf(assignment: CaseCrewAssignment, readiness?: CrewReadiness): string {
  return unseenChangeText(assignment, readiness?.gaps.some((gap) => gap.kind === 'drawing_update'))
}

type FormProps = {
  caseId?: number
  calendar?: WorkCalendar
  crews: Crew[]
  contacts: CrewContact[]
  photoLists: PhotoList[]
  workStandards: WorkStandardList[]
  listedElsewhere: string[]
  siteVisits: CrewAssignment[]
  needs: Needed[]
  editingId?: number
  initial?: CrewAssignmentInput & { photoItems?: CrewPhotoItem[]; workOrders?: CrewWorkOrder[]; extraAsks?: CrewExtraAsk[] }
  startWith?: Partial<Pick<CrewAssignmentInput, 'trade' | 'crewName' | 'crewPhone' | 'startsOn' | 'endsOn'>>
  submitLabel: string
  onSubmit: (input: CrewAssignmentInput) => Promise<boolean>
  offersShift?: (input: CrewAssignmentInput) => boolean
  onShift?: (input: CrewAssignmentInput, opener: HTMLElement) => void
  onCancel?: () => void
  onClose?: () => void
  closeLabel?: string
  startsAtPay?: boolean
}

function AssignmentForm({ startsAtPay, caseId, calendar, crews, contacts, photoLists, workStandards, listedElsewhere, siteVisits, needs, editingId, initial, startWith, submitLabel, onSubmit, offersShift, onShift, onCancel, onClose, closeLabel = '取消' }: FormProps) {
  const listId = useId()
  const [input, setInput] = useState<CrewAssignmentInput>(() => initial ?? { ...emptyInput(calendar), ...startWith })
  const initialAmount = initial?.dayRate ?? initial?.agreedPay
  const [opened, setOpened] = useState(input)
  const [planned, setPlanned] = useState<CrewDates>(input)
  const [glance, setGlance] = useState({ text: '', about: input })
  const [payDecided, setPayDecided] = useState(false)
  const [sameCrew, setSameCrew] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<CrewAssignmentInput>) => setInput((current) => ({ ...current, ...patch }))
  const previousCrew = initial?.crewName ?? ''
  const renameTo = (name: string) => crewRename(contacts, previousCrew, name)
  const phoneOf = (name: string) => (renameTo(name) === 'unknown' && !sameCrew && input.crewPhone === initial?.crewPhone ? '' : input.crewPhone)
  const rename = renameTo(input.crewName)
  const replaced = rename === 'unknown' && !sameCrew
  const crewPhone = phoneOf(input.crewName)
  const orderDecidesPay = Boolean(initial?.workOrders?.length) && !replaced
  const payLeftBehind = replaced && !payDecided && initialAmount ? initialAmount : null
  const bookings = useBookingConflicts(input, calendar, editingId)
  const crewDays = crewCalendar(calendar, input.sundayWork)
  const offWarning = rangeOffDaysText(crewDays, input.startsOn, input.endsOn)
  const workDays = workingDaysHint(crewDays, input.startsOn, input.endsOn)
  const alongside = siteOverlapText(siteVisits, { ...input, id: editingId }, calendar)
  const inTheWay = initial && editingId !== undefined && offersShift?.(input) ? runsInto(siteVisits, { id: editingId, startsOn: initial.startsOn, endsOn: initial.endsOn }, input).map((visit) => `${visit.trade} ${formatDay(visit.startsOn)}`).join('、') : ''
  const trade = input.trade
  const agreed = useAgreedPay({
    caseId: editingId === undefined ? caseId : undefined,
    crewName: input.crewName,
    trade,
    saved: { text: initialAmount ? String(initialAmount) : '', byDay: Boolean(initial?.dayRate) },
  })
  const byDay = agreed.byDay
  const photos = usePhotoChoice({ lists: photoLists, listedElsewhere, trade, saved: initial && { trade: initial.trade, items: initial.photoItems ?? [] } })
  const standards = useTradeChoice({ trade, suggested: linesForTrade(workStandards, trade, maxStandards), saved: initial && { trade: initial.trade, lines: initial.standards ?? [] } })
  const pay = payLeftBehind === null ? agreed.text : ''
  const setPay = (text: string) => {
    setPayDecided(true)
    agreed.type(text)
  }
  const amount = payAmountOf(pay, byDay ? maxDayRate : maxClaimAmount)
  const [choices, setChoices] = useState<ExtraChoices>({})
  const [extrasMissed, setExtrasMissed] = useState(false)
  const asks = byDay || orderDecidesPay || replaced || !amount || amount === initial?.agreedPay ? [] : (initial?.extraAsks ?? [])
  const undecided = extrasUndecided(asks, choices)

  const checks = [bookings, agreed.lookup]
  const uncheckedAtSubmit = useRef({ bookings: false, pay: false })
  const submission = useWhenLoaded([...needs, ...checks], () => {
    const late = uncheckedAtSubmit.current
    const news = [late.bookings && bookings.conflicts.length > 0 && '撞期', late.pay && agreed.prefilled && '上次的工錢'].filter(Boolean).join('、')
    uncheckedAtSubmit.current = { bookings: false, pay: false }
    setGlance({ text: news && `剛查到${news}，看一下，沒問題再按一次「${submitLabel}」`, about: input })
    if (!news) {
      void store()
    }
  })
  const handling = busy || submission.waiting

  async function storeOnceChecked(): Promise<boolean> {
    if (amount === undefined || handling || !input.trade.trim() || !input.startsOn) {
      return false
    }
    if (allLoaded([...needs, ...checks])) {
      return store()
    }
    uncheckedAtSubmit.current = { bookings: bookings.phase !== 'ready', pay: agreed.lookup.phase !== 'ready' }
    submission.start()
    return false
  }

  const { form, submit } = useKeepTyping({
    value: [input, agreed.typed, byDay, sameCrew, photos.typed, standards.typed, choices],
    saved: [opened, initialAmount ? String(initialAmount) : null, Boolean(initial?.dayRate), false, null, null, {}],
    what: `${input.trade.trim() || '新'}的排程`,
    save: storeOnceChecked,
  })

  const close = useGuardedClose(form, () => onClose?.())

  const toSave = (pay: number | null): CrewAssignmentInput => ({ ...input, crewPhone, sameCrew: rename !== 'none' && !replaced ? true : undefined, agreedPay: byDay ? null : pay && payWithExtras(pay, asks, choices), dayRate: byDay ? pay : null, photoList: photos.toSave, standards: standards.toSave, ...(asks.length > 0 && { extras: extrasToSave(asks, choices) }) })

  async function store(): Promise<boolean> {
    if (amount === undefined) {
      return false
    }
    if (undecided) {
      setExtrasMissed(true)
      return false
    }
    setGlance({ text: '', about: input })
    setBusy(true)
    const saved = await onSubmit(toSave(amount))
    setBusy(false)
    if (saved && !onCancel) {
      const next = { ...emptyInput(), startsOn: input.startsOn }
      setInput(next)
      setOpened(next)
      agreed.reset()
      photos.reset()
      standards.reset()
    }
    return saved
  }

  function pickContact(value: string) {
    const [id, trade] = value.split('|')
    const contact = contacts.find((entry) => String(entry.id) === id)
    if (contact) {
      set(contactPatch(input, contact, trade ?? ''))
    }
  }

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      {contacts.length > 0 && (
        <label className="field">
          <span>從師傅通訊錄選</span>
          <select className="input" value={pickedContact(contacts, input)} onChange={(e) => pickContact(e.target.value)}>
            <option value="">選擇師傅，自動填入工種與電話</option>
            {contactsByTrade(contacts).map((group) => (
              <optgroup key={group.trade} label={group.trade}>
                {group.contacts.map((contact) => (
                  <option key={`${group.trade}-${contact.id}`} value={`${contact.id}|${group.trade}`}>
                    {crewOptionText(contact)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <div className="grid-2">
        <label className="field">
          <span>工種</span>
          <input
            className="input"
            placeholder="例：水電"
            list={`${listId}-trades`}
            value={input.trade}
            onChange={(e) => set({ trade: e.target.value })}
          />
          <datalist id={`${listId}-trades`}>
            {knownTrades(crews).map((trade) => (
              <option key={trade} value={trade} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>師傅</span>
          <input
            className="input"
            placeholder="例：阿明"
            list={`${listId}-crews`}
            value={input.crewName}
            onChange={(e) => set(crewAutofill(crews, { ...input, crewPhone: phoneOf(e.target.value) }, e.target.value))}
          />
          <datalist id={`${listId}-crews`}>
            {crewOptions(crews, input.trade).map((crew) => (
              <option key={`${crew.name}-${crew.trade}`} value={crew.name} label={[crew.trade, crew.phone].filter(Boolean).join('・')} />
            ))}
          </datalist>
        </label>
      </div>
      <CrewGlance track={contactForPayee(contacts, input.crewName)?.track} />
      {rename === 'unknown' && (
        <div className={replaced ? 'notice notice--warning stack' : 'stack'} role="group" aria-label="換師傅">
          {replaced && (
            <p>
              換掉{previousCrew}：他手上的連結會停用，確認過的日期與工錢也重新開始{initial?.workOrders?.length ? '，發包單會刪掉' : ''}。存好後再把新的連結傳給{input.crewName.trim() || '新的師傅'}。
            </p>
          )}
          <label className="checkbox">
            <input type="checkbox" checked={sameCrew} onChange={(e) => setSameCrew(e.target.checked)} />
            同一個人，只是改名字
          </label>
        </div>
      )}
      <div className="grid-2">
        <label className="field">
          <span>進場日</span>
          <input className="input" type="date" value={input.startsOn} onChange={(e) => set({ startsOn: e.target.value, ...(initial && { endsOn: endWithSameLength(crewDays, planned, e.target.value) }) })} />
        </label>
        <label className="field">
          <span>完成日（選填）</span>
          <input className="input" type="date" min={input.startsOn} value={input.endsOn} onChange={(e) => {
            set({ endsOn: e.target.value })
            setPlanned({ startsOn: input.startsOn, endsOn: e.target.value })
          }} />
        </label>
      </div>
      {workDays && <p className="hint">{workDays}</p>}
      {alongside && <p className="hint">同一個工地還有：{alongside}</p>}
      {offWarning && (
        <p className="notice notice--warning" role="status">
          {offWarning}。{shiftedEntryText(calendar, input.startsOn, input.endsOn, input.sundayWork)}仍可儲存，記得跟師傅講好那幾天不進場。
        </p>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={input.sundayWork} onChange={(e) => set({ sundayWork: e.target.checked })} />
        週日也上工
      </label>
      <label className="field">
        <span>師傅電話（選填）</span>
        <input className="input" type="tel" value={crewPhone} onChange={(e) => set({ crewPhone: e.target.value })} />
      </label>
      {orderDecidesPay && initialAmount && <p className="muted">議定工錢 {unbrokenMoney(initialAmount)}，要改請改發包單，師傅會再確認一次。</p>}
      {!orderDecidesPay && (
        <>
          <div className="chip-row" role="group" aria-label="工錢算法">
            <button type="button" className={`chip-link${byDay ? '' : ' chip-link--active'}`} aria-pressed={!byDay} onClick={() => agreed.chooseByDay(false)}>
              包工（講好總價）
            </button>
            <button type="button" className={`chip-link${byDay ? ' chip-link--active' : ''}`} aria-pressed={byDay} onClick={() => agreed.chooseByDay(true)}>
              點工（每工單價）
            </button>
          </div>
          <MoneyField label={byDay ? '每工單價（選填，NT$）' : '議定工錢（選填，NT$）'} placeholder={byDay ? '例：2800' : '例：65000'} value={pay} autoFocus={startsAtPay} onChange={setPay}>
            {agreed.hint && <span className="hint">{agreed.hint}</span>}
            <span className="hint">
              {byDay
                ? '一人做一天算一工，師傅在進場連結回報出工人數；業主看不到。'
                : '這位師傅看得到，業主看不到。'}
            </span>
          </MoneyField>
          <LookupNote need={agreed.lookup} loading="正在查上次的工錢…" failed="沒查到這位師傅上次的工錢，可以直接填。" />
          <MoneyReading text={pay} explained />
          <ExtrasInPay asks={asks} pay={amount ?? null} choices={choices} error={extrasMissed && undecided ? '先選追加的錢有沒有含在工錢裡' : ''} onChoose={setChoices} />
        </>
      )}
      {payLeftBehind !== null && (
        <p className="notice notice--action">
          <span>
            和{previousCrew}講的 {unbrokenMoney(payLeftBehind)} 沒有帶過來。
          </span>
          <button type="button" className="button button--secondary button--small" onClick={() => setPayDecided(true)}>
            一樣的工錢
          </button>
        </p>
      )}
      <ErrorText message={amount === undefined ? `${byDay ? '每工單價' : '議定工錢'}請填大於 0 的整數，或留空` : ''} />
      <label className="field">
        <span>備註（會一起傳給師傅）</span>
        <input className="input" placeholder="例：先拆舊磁磚、停車在後巷" value={input.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <StandardsField standards={standards} trade={trade} />
      <PhotoListField photos={photos} />
      <LookupNote need={bookings} loading="正在查這位師傅有沒有撞期…" failed="沒查到這位師傅那幾天有沒有別的工地。" />
      {bookings.conflicts.length > 0 && (
        <p className="notice notice--warning" role="status">
          {conflictNotice(input.crewName, bookings.conflicts)}
        </p>
      )}
      <ErrorText message={glance.about === input ? glance.text : ''} />
      {submission.failed && (
        <LoadRetryNotice text="資料沒載入完（施作規範、拍照清單、通訊錄、撞期或上次的工錢），現在存可能會漏，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
      )}
      {offersShift?.(input) && (
        <div className="stack">
          {inTheWay && <p className="text-warning">和後面的{inTheWay}撞在一起</p>}
          <button type="button" className={`button button--block ${inTheWay ? 'button--primary' : 'button--secondary'}`} disabled={handling || amount === undefined || !input.trade.trim() || !allLoaded(needs)} onClick={(event) => (undecided ? setExtrasMissed(true) : amount !== undefined && onShift?.(toSave(amount), event.currentTarget))}>
            後面的一起順延
          </button>
        </div>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel ?? close}>
          {closeLabel}
        </button>
        <button type="submit" className={`button ${inTheWay ? 'button--secondary' : 'button--primary'}`} disabled={handling || amount === undefined || !input.trade.trim() || !input.startsOn} aria-busy={handling}>
          {handling ? '處理中…' : inTheWay ? '只改這一組' : submitLabel}
        </button>
      </div>
    </form>
  )
}

function pickedContact(contacts: CrewContact[], { crewName, trade }: CrewAssignmentInput): string {
  const listed = contactsByTrade(contacts).flatMap((group) => group.contacts.map((contact) => ({ trade: group.trade, contact })))
  const picked = crewName.trim() && listed.find((entry) => entry.contact.name === crewName.trim() && sameTrade(entry.trade, trade))
  return picked ? `${picked.contact.id}|${picked.trade}` : ''
}

function payAmountOf(text: string, max: number): number | null | undefined {
  if (!text.trim()) {
    return null
  }
  const amount = parseMoney(text)
  return amount !== null && amount > 0 && amount <= max ? amount : undefined
}

function AgreedPay({ assignment, shared }: { assignment: CrewAssignment; shared: SharedNotes }) {
  const terms = payTermsOf(assignment)
  if (!terms) {
    return null
  }
  const ordered = Boolean(assignment.workOrders?.length)
  const line = terms.perDay ? null : designerPayLine(terms.amount, assignment.chargedPay ?? assignment.claimedPay, assignment.directPay)
  const extras = extraLines(assignment)
  const stated = extras.filter(({ missing }) => !missing).map(({ text }) => `・${text}`)
  const ack = designerPayAckLine(terms, assignment.payAck)
  return (
    <div className="crew-row__pay-line">
      {line && <p className={line.over ? 'notice notice--warning' : 'muted'}>{[line.text, ...stated]}</p>}
      {extras.map(({ id, text, missing }) => missing && <p key={id} className="text-warning">{text}</p>)}
      {!ordered && (ack || !shared.has('payNotAgreed')) && (
        <div className="crew-row__pay-ack">
          {ack ? <span className={ack.agreed ? 'crew-status crew-status--confirmed' : 'crew-status crew-status--overdue'}>{ack.text}</span> : <span className="muted">師傅還沒在連結同意工錢</span>}
        </div>
      )}
    </div>
  )
}

type RunAction = (action: () => Promise<unknown>) => Promise<boolean>

type RowProps = {
  group: VisitGroup
  hidden: boolean
  assignment: CaseCrewAssignment
  crews: CaseCrewAssignment[]
  today: string
  clashes: Clash[]
  justAdded: boolean
  leads: boolean
  startOrder: boolean
  knownCrews: Crew[]
  contacts: CrewContact[]
  photoLists: PhotoList[]
  workStandards: WorkStandardList[]
  formNeeds: Needed[]
  listedElsewhere: string[]
  past: boolean
  run: RunAction
  findOpen: FindOpen
  calendar?: WorkCalendar
  caseData: Case
  readiness?: CrewReadiness
  shared: SharedNotes
  othersUninsured: boolean
  onReminded?: () => void
  onShift: (start: ShiftStart, opener: HTMLElement) => void
  onCallOff: (visitId: number) => void
}

function expenseLink(assignment: CrewAssignment): string {
  const params = new URLSearchParams({ tab: 'expenses', payee: assignment.crewName || `${assignment.trade}師傅`, trade: assignment.trade })
  const pay = crewPayExpense(assignment)
  if (pay) {
    params.set('amount', String(pay.amount))
    params.set('note', pay.note)
  }
  return `/cases/${assignment.caseId}?${params.toString()}`
}

function crewStatus(assignment: CrewAssignment, findOpen: FindOpen, past: boolean, datesTold: boolean): string {
  if (assignment.doneAt) {
    return `${assignment.doneBy} ${formatShortDateTime(assignment.doneAt)} 回報完工`
  }
  if (past) {
    return '過了預定完工日還沒回報'
  }
  if (assignment.arrivedAt) {
    return `${formatShortDateTime(assignment.arrivedAt)} 到工地`
  }
  if (assignment.confirmedAt && assignment.confirmedByPhone) {
    return `${formatShortDateTime(assignment.confirmedAt)} 電話確認可以進場`
  }
  if (assignment.confirmedAt) {
    return `${assignment.confirmedBy} ${formatShortDateTime(assignment.confirmedAt)} 確認可以進場`
  }
  if (datesTold && datesUnseen(assignment)) {
    return ''
  }
  const open = findOpen('crew', assignment.id)
  const phase = sendPhase(open)
  const datesSeen = crewDatesSeenLabel(assignment, phase === 'seen')
  if (datesSeen) {
    return datesSeen
  }
  if (phase === 'seen') {
    return `${openedLabel(open, '師傅')}，還沒確認進場`
  }
  return phase === 'sent' ? openedLabel(open, '師傅') : ''
}

function statusClass(assignment: CrewAssignment, past: boolean): string {
  if (assignment.doneAt) {
    return 'crew-status crew-status--confirmed'
  }
  if (past) {
    return 'crew-status crew-status--overdue'
  }
  return assignment.confirmedAt ? 'crew-status crew-status--confirmed' : 'muted'
}

type OpenChoice = { visit: string; open: boolean }

function linksToVisit(hash: string, assignmentId: number): boolean {
  return hash === `#${scheduleAnchor(assignmentId)}` || hash === `#${photoListAnchor(assignmentId)}` || hash === `#${crewPayAnchor(assignmentId)}`
}

function useCrewFold(assignmentId: number, startsOpen: boolean) {
  const { hash, key } = useLocation()
  const visit = `${key}${hash}`
  const [choice, setChoice] = useState<OpenChoice | null>(null)
  const linked = linksToVisit(hash, assignmentId)
  const open = linked && choice?.visit !== visit ? true : (choice?.open ?? startsOpen)
  return { open, linked, toggle: () => setChoice({ visit, open: !open }), keepOpen: () => setChoice({ visit, open: true }) }
}

function useEditArrival(assignmentId: number): VisitEdit | undefined {
  const { hash, state, key } = useLocation()
  const edit = linksToVisit(hash, assignmentId) ? (state as { edit?: VisitEdit } | null)?.edit : undefined
  const [opened, setOpened] = useState('')
  if (!edit || opened === key) {
    return undefined
  }
  setOpened(key)
  return edit
}

type RescheduleReply = { accepted: boolean; assignment: CrewAssignment; token: string }

function AssignmentRow({ assignment, group, hidden, crews, today, clashes, justAdded, leads, startOrder, knownCrews, contacts, photoLists, workStandards, listedElsewhere, formNeeds, past, run, findOpen, calendar, caseData, readiness, shared, othersUninsured, onReminded, onShift, onCallOff }: RowProps) {
  const [editing, setEditing] = useState<VisitEdit | false>(false)
  const arrivedToEdit = useEditArrival(assignment.id)
  if (arrivedToEdit) {
    setEditing(arrivedToEdit)
  }
  const { hash, key: arrival } = useLocation()
  const payArrival = hash === `#${crewPayAnchor(assignment.id)}` ? arrival : ''
  const [linkToken, setLinkToken] = useState('')
  const [linkWork, setLinkWork] = useState<CrewMessageItem[]>([])
  const [linkSelections, setLinkSelections] = useState<CrewSelectionCount>()
  const [linkDrawings, setLinkDrawings] = useState<CrewDrawingNames>({})
  const [reply, setReply] = useState<RescheduleReply | null>(null)
  const [news, setNews] = useState<CrewNews | null>(null)
  const [decidingExtras, setDecidingExtras] = useState(false)
  const [payIncluded, setPayIncluded] = useState<boolean | null>(null)
  const [saves, setSaves] = useState(0)
  const [undoKey, setUndoKey] = useState('')
  const [recordingCall, setRecordingCall] = useState(false)
  const item = useRef<HTMLLIElement>(null)
  const savedLine = useRef<HTMLParagraphElement>(null)
  const navigate = useNavigate()
  const unseen = unseenOf(assignment, readiness)
  const tellsChanges = unseen !== '' || Boolean(assignment.dateChange && !past)
  const waiting = unseen ? withoutDrawingUpdates(readiness) : readiness
  const crewGap = waiting?.gaps.find((gap) => gap.kind === 'crew')
  const neverAsked = crewGap !== undefined && !crewGap.sent
  const ahead = assignment.doneAt === null && !past && (group === 'coming' || neverAsked)
  const missing = ahead ? withoutCrewGap(waiting) : waiting
  const status = past && !assignment.doneAt && shared.has('overdue') ? '' : crewStatus(assignment, findOpen, past, unseen !== '')
  const changesSeen = changesSeenText(assignment)
  const waitsForPhone = waitsForPhoneConfirm(assignment, today)
  const askedInReadiness = Boolean(missing?.gaps.some((gap) => gap.kind === 'crew'))
  const askText = neverAsked ? '還沒請師傅確認進場' : '師傅還沒確認進場'
  const tape = visitTape(assignment, calendar, today)
  const inProgress = group === 'now' || group === 'resting'
  const sharing = linkToken !== '' || reply !== null || news !== null
  const payWaiting = payUnconfirmed(assignment)
  const withPay = payIncluded ?? payWaiting
  const terms = payTermsOf(assignment)
  const pendingOrders = pendingWorkOrders(assignment.workOrders)
  const payOnly = terms !== null && payWaiting && (past || assignment.doneAt !== null)
  const sendsHere = !sharing && (unseen !== '' || !past || payWaiting)
  const reviewing = crewReviewState(assignment) === 'pending'
  const payable = !reviewing && (past || assignment.doneAt !== null || Boolean(assignment.dayRate)) && crewPayExpense(assignment) !== null
  const who = crewWho(assignment)
  const showsSend = sendsHere && !reviewing && (!payable || payWaiting || unseen !== '')
  const dial = assignment.crewPhone && telHref(assignment.crewPhone)
  const showsDial = dial !== '' && !(showsSend && payable)
  const payChoice = terms && !payOnly ? (
    <label className="checkbox">
      <input type="checkbox" checked={withPay} onChange={(e) => setPayIncluded(e.target.checked)} />
      {pendingOrders.length > 0 ? '訊息附上發包單' : '訊息附上議定工錢'}
    </label>
  ) : undefined

  const startEditing = useGuardedClose(item, () => {
    setSaves(0)
    setEditing('date')
  })

  const fold = crewFold(assignment, crews, today, missing, shared)
  const mark = fold?.kind === 'ahead' ? crewMark(assignment, today, unseen, waiting) : null
  const [startsOpen] = useState(fold === null || justAdded || startOrder)
  const { open, linked, toggle, keepOpen } = useCrewFold(assignment.id, startsOpen)
  const folded = fold !== null && !open
  const toggleFold = useGuardedClose(item, toggle)

  const { menu, confirm } = useRowMenu({
    subject: `${assignment.trade} ${who}`,
    actions: [
      { label: '改期、編輯', onSelect: startEditing },
      ...(assignment.doneAt === null && !past ? [{ label: assignment.crewName ? '找別人來做' : '找師傅來做', onSelect: () => void navigate(standInPath(assignment.id)) }] : []),
      ...(sendsHere && !showsSend ? [{ label: '傳給師傅', onSelect: () => askThenSend() }] : []),
      ...(dial && !showsDial ? [{ label: '撥打', onSelect: () => dialCrew(dial) }] : []),
      { label: '記下講好的', onSelect: () => recordCall() },
      ...(payable ? [] : [{ label: '記工資', onSelect: () => void navigate(expenseLink(assignment)) }]),
      ...(assignment.doneAt === null ? [{ label: '不用再進場', onSelect: () => onCallOff(assignment.id) }] : []),
    ],
    remove: {
      label: `${assignment.trade}${assignment.crewName && `・${assignment.crewName}`} 的排程`,
      consequence: crewDeleteConsequence(assignment),
      onDelete: deleteThenReload(run, () => visitsApi.deleteCrewAssignment(assignment.id)),
    },
  })

  function dialCrew(number: string) {
    rememberCall(`visit:${assignment.id}`)
    window.location.assign(number)
  }

  function recordCall() {
    keepOpen()
    setRecordingCall(true)
  }

  function stopSharing() {
    setLinkToken('')
    setReply(null)
    setNews(null)
  }

  function undoMove() {
    void run(async () => {
      await crewShiftApi.undo(assignment.caseId, undoKey)
      setUndoKey('')
      setSaves(0)
      stopSharing()
    })
  }

  function showReply(resolved: RescheduleReply) {
    setNews(null)
    setReply(resolved)
  }

  function sendToCrew(current: CrewAssignment = assignment) {
    const undecided = Boolean(current.workOrderExtras?.length) && (!tellsChanges || pendingWorkOrders(current.workOrders).length > 0)
    setDecidingExtras(undecided)
    if (undecided) {
      keepOpen()
      stopSharing()
    } else {
      openMessage()
    }
  }

  function openMessage() {
    keepOpen()
    setDecidingExtras(false)
    void run(async () => {
      const link = await casePageApi.crewAssignmentLink(assignment.id)
      if (tellsChanges) {
        setLinkToken('')
        setNews({ assignment, before: assignment.dateChange, token: link.token })
        return
      }
      setLinkWork(link.work.items)
      setLinkSelections(link.selections)
      setLinkDrawings(link)
      setLinkToken(link.token)
    })
  }

  const askThenSend = useGuardedSend(() => sendToCrew())

  useEffect(() => {
    const target = savedLine.current ?? item.current
    return saves > 0 && target ? revealWhenSettled(target) : undefined
  }, [saves, assignment.startsOn, assignment.endsOn])

  const offersShift = (dates: Pick<CrewAssignmentInput, 'startsOn' | 'endsOn'>) => assignment.doneAt === null && canShiftLater(crews, assignment, dates, calendar, today)

  function shiftLater(target: Omit<ShiftTarget, 'visit'>, opener: HTMLElement) {
    const onShifted = () => {
      setEditing(false)
      stopSharing()
      keepOpen()
    }
    onShift({ target: { visit: assignment, ...target }, onShifted }, opener)
  }

  if (editing) {
    const startsAtPay = editing === 'pay' && !assignment.workOrders?.length
    return (
      <li id={startsAtPay ? undefined : scheduleAnchor(assignment.id)} className="group__item visit visit--editing" hidden={hidden}>
        <AssignmentForm
          calendar={calendar}
          crews={knownCrews}
          contacts={contacts}
          photoLists={photoLists}
          workStandards={workStandards}
          listedElsewhere={listedElsewhere}
          siteVisits={crews}
          needs={formNeeds}
          startsAtPay={startsAtPay}
          editingId={assignment.id}
          initial={assignment}
          submitLabel="儲存"
          onCancel={() => setEditing(false)}
          offersShift={offersShift}
          onShift={(input, opener) => shiftLater({ dates: input, crewName: input.crewName, edited: input }, opener)}
          onSubmit={async (input) => {
            const result = await saveWith(run, () => visitsApi.updateCrewAssignment(assignment.id, input))
            if (result.ok) {
              setEditing(false)
              keepOpen()
              setSaves((count) => count + 1)
              setUndoKey(result.value?.undoKey ?? '')
              const changed = newsAfterSaving(assignment, result.value)
              setNews(changed)
              if (changed || (result.value && (!result.value.shareToken || !sameDates(assignment, result.value)))) {
                setLinkToken('')
                setReply(null)
              }
            }
            return result.ok
          }}
        />
      </li>
    )
  }

  const title = (
    <span className="group__title">
      {assignment.trade}
      {assignment.crewName && <span className="muted">・{assignment.crewName}</span>}
    </span>
  )
  const dates = formatDayRange(assignment.startsOn, assignment.endsOn)
  const day = inProgress && dayOfVisit(tape, group === 'resting')
  const foldRow = fold && (
    <button type="button" className="crew-fold" aria-expanded={open} onClick={toggleFold}>
      <span className="crew-fold__main">
        {title}
        {folded && mark && <span className={`crew-mark crew-mark--${mark.tone}`}>{mark.text}</span>}
        <span className="crew-fold__facts">
          <span>{dates}</span>
          {day && <span>{day}</span>}
          {folded && fold.note && <span className={fold.kind === 'done' ? 'crew-fold__done' : 'crew-fold__lacks'}>{fold.note}</span>}
        </span>
        {folded && clashes.length > 0 && <span className="crew-fold__note text-danger">撞期：{clashes.map((clash) => `${daysText(clash.days)}也排在${clashSites(clash, assignment.caseId)}`).join('、')}</span>}
      </span>
      <span aria-hidden="true">{open ? '▴' : '▾'}</span>
    </button>
  )
  const itemClass = `group__item visit visit--${group}${fold ? ' crew-card--foldable' : ''}`
  const tapeStyle = { '--days': tapeTicks(tape), '--gone': `${(tape.gone / tape.days) * 100}%` } as CSSProperties
  const foot = (
    <div className="card-foot">
      {showsSend && (
        <button type="button" className={`button ${leads ? 'button--primary' : 'button--secondary'} button--small`} aria-label={unseen ? `傳給師傅：${unseen}` : undefined} onClick={() => askThenSend()}>
          傳給師傅
        </button>
      )}
      {payable && (
        <Link className="button button--secondary button--small" to={expenseLink(assignment)}>
          記工資
        </Link>
      )}
      {showsDial && (
        <a className="button button--secondary button--small" href={dial} data-call={`visit:${assignment.id}`}>
          撥打
        </a>
      )}
      {menu}
    </div>
  )

  if (folded) {
    return (
      <li ref={item} id={scheduleAnchor(assignment.id)} tabIndex={-1} className={itemClass} style={tapeStyle} hidden={hidden}>
        {foldRow}
        {(inProgress || (leads && group === 'coming')) && foot}
        {confirm}
      </li>
    )
  }

  function newsShared({ assignment: told, before }: CrewNews) {
    setUndoKey('')
    if (before) {
      rememberDatesTold(told)
    }
  }

  const saved = saves > 0 && (
    <p ref={news ? savedLine : undefined} className="crew-card__saved" role="status">
      ✓ 已儲存
      {undoKey && (
        <button type="button" className="button button--quiet button--small" onClick={undoMove}>
          改回原本日期
        </button>
      )}
    </p>
  )

  const insurance = assignmentInsuranceWarning(assignment, today)
  const readinessGaps = <CrewReadinessGaps caseData={caseData} readiness={missing} crewStatus={status} others={saysAsked(shared)} phoneConfirm={waitsForPhone ? { visitId: assignment.id, who, onChanged: () => void run(() => Promise.resolve()) } : undefined} onChanged={onReminded} />
  const payAndPhotos = (
    <>
      {assignment.doneAt === null && payUnset(assignment) && (
        <CrewPayQuickEdit crew={assignment} who={who} sendsElsewhere onSaved={() => run(() => Promise.resolve())} />
      )}
      <CrewWorkOrders assignment={assignment} who={who} run={run} startsOpen={startOrder} offered={!past && assignment.doneAt === null} asking={decidingExtras} onSaved={sendToCrew} onSend={openMessage} />
      <CrewPhotoChecklist assignment={assignment} run={run} />
    </>
  )

  return (
    <li ref={item} id={scheduleAnchor(assignment.id)} tabIndex={-1} className={itemClass} style={tapeStyle} hidden={hidden}>
      {foldRow ?? (
        <div className="row">
          {title}
          <span className="muted">{dates}</span>
          {day && <span className="visit__day">{day}</span>}
        </div>
      )}
      {!news && saved}
      {Boolean(assignment.coveredDays?.length) && <p className="muted">{offDaysText(assignment.coveredDays ?? [])}</p>}
      <ClashLines clashes={clashes} caseId={assignment.caseId} />
      {!askedInReadiness && (waitsForPhone || assignment.confirmedByPhone) && assignment.doneAt === null ? (
        <PhoneConfirm visitId={assignment.id} who={who} byPhone={assignment.confirmedByPhone === true} onChanged={() => void run(() => Promise.resolve())}>
          <p className={statusClass(assignment, past)}>{status || (saysAsked(shared) ? '進場確認' : askText)}</p>
        </PhoneConfirm>
      ) : (
        (status || (ahead && crewGap)) && !askedInReadiness && <p className={statusClass(assignment, past)}>{status || askText}</p>
      )}
      {(assignment.takeOver || assignment.leaves) && (
        <Suspense fallback={null}>
          <VisitRecords visit={assignment} />
        </Suspense>
      )}
      {unseen && <p className="visit__news">{unseen}</p>}
      {changesSeen && <p className="muted">{changesSeen}</p>}
      {assignment.reschedule && <RescheduleRequest assignment={assignment} calendar={calendar} run={run} onResolved={showReply} offersShift={offersShift} onShift={(dates, opener) => shiftLater({ dates }, opener)} />}
      <UnfinishedWork
        items={assignment.unfinished}
        onResolve={(key) => run(() => visitsApi.resolveCrewUnfinished(assignment.id, { itemKeys: [key] }))}
      />
      {assignment.doneNote && <p className="pre-wrap">{assignment.doneNote}</p>}
      <PhotoLinks ids={assignment.photoIds} srcFor={photoUrl} alt={`${assignment.trade}完工照片`} />
      <CrewDoneReview assignment={assignment} run={run} payArrival={payArrival} />
      {assignment.nextTrade && <NextTradeNotify quiet={!assignment.doneConfirmedAt || payUnset(assignment)} key={assignment.nextTrade.assignmentId} caseName={assignment.caseName} notice={assignment.nextTrade} caseId={assignment.caseId} onChanged={() => void run(() => Promise.resolve())} />}
      {reply && (
        <ShareActions
          reveal
          token={reply.token}
          title={reply.accepted ? '已改日期，回覆師傅' : '已維持原日期，回覆師傅'}
          previewLabel="預覽師傅畫面"
          onClose={stopSharing}
          message={rescheduleReply(reply.assignment, reply.accepted, shareUrl(reply.token))}
          onShared={() => rememberDatesTold(reply.assignment)}
        />
      )}
      {news && saved}
      {news && <ShareActions reveal token={news.token} title={crewNewsTitle(news)} previewLabel="預覽師傅畫面" message={crewNewsMessage(news, shareUrl(news.token), withPay)} extra={payChoice} onShared={() => newsShared(news)} onClose={stopSharing} />}
      {linkToken && !reply && (
        <ShareActions
          reveal
          token={linkToken}
          title="連結已產生，傳給師傅"
          previewLabel="預覽師傅畫面"
          onClose={stopSharing}
          message={payOnly && pendingOrders.length > 0 ? workOrderMessage(assignment, pendingOrders, shareUrl(linkToken)) : payOnly ? agreedPayMessage(assignment, terms, shareUrl(linkToken)) : crewMessage(assignment, shareUrl(linkToken), linkWork, withPay, linkSelections, linkDrawings)}
          extra={payChoice}
          onShared={payOnly ? undefined : () => void run(() => rememberDatesTold(assignment))}
          undoable
        />
      )}
      {linkToken && !reply && !payOnly && (
        <Suspense>
          <SentAlong assignment={assignment} onSave={(input) => run(() => visitsApi.updateCrewAssignment(assignment.id, input))} />
        </Suspense>
      )}
      {foot}
      {confirm}
      {!ahead && readinessGaps}
      {(!ahead || insurance?.level === 'danger') && <InsuranceWarningLine assignment={assignment} listedBelow={othersUninsured} />}
      {assignment.note && <p className="pre-wrap">{assignment.note}</p>}
      {!ahead && <AgreedPay assignment={assignment} shared={shared} />}
      <PhoneAgreements
        place={{ visitId: assignment.id, contactId: 0 }}
        crewName={assignment.crewName}
        visit={assignment}
        agreements={assignment.phoneAgreements ?? []}
        startsOpen={recordingCall}
        hiddenWhenEmpty
        onClosed={() => setRecordingCall(false)}
        onChanged={() => void run(() => Promise.resolve())}
      />
      {assignment.dayRate && (
        <Suspense fallback={null}>
          <CrewLaborDays assignment={assignment} run={run} />
        </Suspense>
      )}
      {ahead ? (
        <VisitRest assignment={assignment} missing={missing} forced={linked || decidingExtras || startOrder}>
          {readinessGaps}
          {insurance?.level !== 'danger' && <InsuranceWarningLine assignment={assignment} listedBelow={othersUninsured} />}
          <AgreedPay assignment={assignment} shared={shared} />
          {payAndPhotos}
        </VisitRest>
      ) : (
        payAndPhotos
      )}
      <CrewHandoffReview assignment={assignment} run={run} />
    </li>
  )
}

function InsuranceWarningLine({ assignment, listedBelow }: { assignment: CaseCrewAssignment; listedBelow: boolean }) {
  const warning = assignmentInsuranceWarning(assignment, todayInTaipei())
  if (!warning) {
    return null
  }
  const listed = listedBelow && warning.level === 'hint'
  if (listed && !warning.contactId) {
    return null
  }
  const text = listed ? '記意外險' : warning.text
  const className = warning.level === 'danger' ? 'text-danger' : 'muted'
  return (
    <p className={`crew-insurance-warning ${className}`}>
      {warning.contactId ? <Link to={`/crews/${warning.contactId}`}>{text} ›</Link> : text}
    </p>
  )
}

type RescheduleProps = {
  assignment: CrewAssignment
  calendar?: WorkCalendar
  run: RowProps['run']
  onResolved: (reply: RescheduleReply) => void
  offersShift: (dates: CrewDates) => boolean
  onShift: (dates: CrewDates, opener: HTMLElement) => void
}

function RescheduleRequest({ assignment, calendar, run, onResolved, offersShift, onShift }: RescheduleProps) {
  const [busy, setBusy] = useState(false)
  const request = assignment.reschedule
  const crewDays = crewCalendar(calendar, assignment.sundayWork)
  const workable = request && workableDates({ ...assignment, workCalendar: calendar }, request)
  const target = workable ?? request
  const bookings = useBookingConflicts(
    { crewName: assignment.crewName, startsOn: target?.startsOn ?? '', endsOn: target?.endsOn ?? '', sundayWork: assignment.sundayWork },
    calendar,
    assignment.id,
  )
  const uncheckedAtAccept = useRef(false)
  const acceptance = useWhenLoaded([bookings], () => {
    const newlyFound = uncheckedAtAccept.current && bookings.conflicts.length > 0
    uncheckedAtAccept.current = false
    if (!newlyFound) {
      void resolve(true)
    }
  })

  if (!request) {
    return null
  }
  const offDays = rangeOffDaysText(crewDays, request.startsOn, request.endsOn)

  function accept() {
    uncheckedAtAccept.current = bookings.phase !== 'ready'
    acceptance.start()
  }

  async function resolve(accept: boolean) {
    setBusy(true)
    await run(async () => {
      const resolved = accept && workable ? await visitsApi.updateCrewAssignment(assignment.id, { ...assignment, ...workable }) : await visitsApi.resolveCrewReschedule(assignment.id, accept)
      const link = await casePageApi.crewAssignmentLink(assignment.id)
      onResolved({ accepted: accept, assignment: resolved, token: link.token })
    })
    setBusy(false)
  }

  return (
    <section className="notice notice--warning stack" aria-label="師傅要求改期">
      <p>
        <span className="badge badge--overdue">師傅要求改期</span> {request.by} {formatShortDateTime(request.requestedAt)}
      </p>
      <p>
        想改到 <strong>{formatDayRange(request.startsOn, request.endsOn)}</strong>
      </p>
      <p className="pre-wrap">原因：{request.reason}</p>
      {request.pickedStartsOn && (
        <p>
          師傅選的 {formatDay(request.pickedStartsOn)}不能施工，改從 {formatDay(request.startsOn)}進場。
        </p>
      )}
      {workable ? <p>這幾天都不能施工，最近可以進場的是 {formatDay(workable.startsOn)}。</p> : offDays && <p>{offDays}</p>}
      {bookings.conflicts.length > 0 && (
        <p className="notice notice--danger" role="alert">
          {rescheduleConflictNotice(assignment.crewName, bookings.conflicts)}
        </p>
      )}
      {acceptance.failed && (
        <LoadRetryNotice text="沒查到這位師傅那幾天有沒有別的工地，所以還沒改期。" onRetry={accept} skipLabel="不檢查，照樣改" onSkip={acceptance.skip} />
      )}
      <div className="button-row">
        <button type="button" className="button button--primary button--small" disabled={busy || acceptance.waiting} aria-busy={acceptance.waiting} onClick={accept}>
          {acceptance.waiting ? '處理中…' : workable ? `改到 ${formatDayRange(workable.startsOn, workable.endsOn)}` : '改成師傅提的日期'}
        </button>
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => resolve(false)}>
          維持原日期
        </button>
        {target && offersShift(target) && (
          <button type="button" className="button button--secondary button--small" disabled={busy || acceptance.waiting} onClick={(event) => onShift(target, event.currentTarget)}>
            後面的一起順延
          </button>
        )}
        <Link className="button button--secondary button--small" to={standInPath(assignment.id)}>
          找別人來做
        </Link>
      </div>
    </section>
  )
}

export default ScheduleTab
