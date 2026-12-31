import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { crewShiftApi } from '../api/crewShift.ts'
import type { Appointment, CrewAssignment, OpenMaterialOrder, ScheduledCrew, ScheduleSite } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import AppointmentList from '../components/AppointmentList.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ClashNotice from '../components/schedule/ClashNotice.tsx'
import CrewVisitDetails from '../components/schedule/CrewVisitDetails.tsx'
import DeliveryList from '../components/schedule/DeliveryList.tsx'
import { DeskBoard } from '../components/schedule/lazyDesk.ts'
import { ShiftSheet } from '../components/schedule/lazyShift.ts'
import ScheduleBoard, { type BoardChoice } from '../components/schedule/ScheduleBoard.tsx'
import ScheduleDayList from '../components/schedule/ScheduleDayList.tsx'
import ShiftPending from '../components/schedule/ShiftPending.tsx'
import type { ShiftStart } from '../components/schedule/ShiftSheet.tsx'
import VisitSheet from '../components/schedule/VisitSheet.tsx'
import { crewWeekPath } from '../lib/crewWeek.ts'
import { todayInTaipei } from '../lib/format.ts'
import { halfYearPath } from '../lib/halfYear.ts'
import { boardDates, boardRows, crewClashes } from '../lib/scheduleBoard.ts'
import { rememberScheduleView, rememberedScheduleView, type ScheduleView } from '../lib/scheduleView.ts'
import { changedDates, type ProposedVisit } from '../lib/scheduleDrag.ts'
import { shiftNoticesFailed, unfinishedNotices } from '../lib/shiftNotices.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/schedule-desk.css'
import { selectionsApi } from '../api/selections.ts'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'
import { daysAwayPath } from '../lib/awayDays.ts'
import { formatDay, formatDayRange, addDays } from '../lib/dateText.ts'

const pageDays = 14
const deskDays = 28
const views: { key: ScheduleView; label: string }[] = [
  { key: 'board', label: '看板' },
  { key: 'list', label: '逐日清單' },
]

function SchedulePage() {
  const today = todayInTaipei()
  const [from, setFrom] = useState(today)
  const [view, setView] = useState(rememberedScheduleView)
  const [assignments, setAssignments] = useState<ScheduledCrew[] | null>(null)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [deliveries, setDeliveries] = useState<OpenMaterialOrder[]>([])
  const [deliveriesFailed, setDeliveriesFailed] = useState(false)
  const [sites, setSites] = useState<ScheduleSite[] | null>(null)
  const [sitesFailed, setSitesFailed] = useState(false)
  const [reads, setReads] = useState(0)
  const [choice, setChoice] = useState<{ opened: number; shown: BoardChoice } | null>(null)
  const [proposed, setProposed] = useState<ProposedVisit | null>(null)
  const [shifting, setShifting] = useState<ShiftStart | null>(null)
  const untold = useLoaded('shift-notices', () => crewShiftApi.notices())
  const daysAway = useLoaded('away', api.listAwayPeriods)
  const [shownDay, setShownDay] = useState<{ day: string } | null>(null)
  const [error, setError] = useState('')
  const opener = useRef<HTMLElement>(null)
  const onBoard = view === 'board'
  const onDesk = useWideScreen() && onBoard
  const spanDays = onDesk ? deskDays : pageDays
  const to = addDays(from, spanDays - 1)
  const clashesTo = addDays(from, deskDays - 1)

  useLayoutEffect(() => {
    window.history.scrollRestoration = 'manual'
    window.scrollTo(0, 0)
    return () => {
      window.history.scrollRestoration = 'auto'
    }
  }, [])

  useEffect(() => {
    let current = true
    api
      .listSchedule(from, clashesTo)
      .then((result) => {
        if (current) {
          setAssignments(result)
          setError('')
        }
      })
      .catch((failure) => current && setError(errorMessage(failure)))
    api
      .listAppointments(from, to)
      .then((result) => current && setAppointments(result))
      .catch(() => current && setAppointments([]))
    return () => {
      current = false
    }
  }, [from, to, clashesTo, reads])

  useEffect(() => {
    let current = true
    selectionsApi
      .listOpenMaterialOrders()
      .then((result) => {
        if (current) {
          setDeliveries(result.orders)
          setDeliveriesFailed(false)
        }
      })
      .catch(() => current && setDeliveriesFailed(true))
    return () => {
      current = false
    }
  }, [reads])

  useEffect(() => {
    if (!onBoard) {
      return undefined
    }
    let current = true
    visitsApi
      .listScheduleSites(from, to)
      .then((result) => {
        if (current) {
          setSites(result)
          setSitesFailed(false)
        }
      })
      .catch(() => current && setSitesFailed(true))
    return () => {
      current = false
    }
  }, [onBoard, from, to, reads])

  const reload = useCallback(() => setReads((count) => count + 1), [])
  const close = useCallback(() => {
    setChoice(null)
    setProposed(null)
  }, [])
  const calendarOf = (caseId: number) => sites?.find((site) => site.caseId === caseId)?.workCalendar
  const dates = useMemo(() => boardDates(from, spanDays), [from, spanDays])
  const clashes = useMemo(() => crewClashes(assignments ?? [], boardDates(from, deskDays), today), [assignments, from, today])
  const shownCrews = useMemo(() => assignments?.filter((crew) => crew.startsOn <= to) ?? null, [assignments, to])
  const rows = useMemo(
    () => (onBoard && shownCrews ? boardRows({ from, today, days: spanDays, sites: sites ?? [], crews: shownCrews, appointments, deliveries, clashes }) : []),
    [onBoard, shownCrews, from, today, spanDays, sites, appointments, deliveries, clashes],
  )

  function show(next: ScheduleView) {
    close()
    setView(next)
    rememberScheduleView(next)
  }

  function showDay(day: string) {
    if (day > to) {
      setFrom(addDays(from, pageDays))
    }
    setShownDay({ day })
  }

  function open(next: BoardChoice, from: HTMLElement) {
    opener.current = from
    setChoice((last) => ({ opened: (last?.opened ?? 0) + 1, shown: next }))
    setProposed('crew' in next && next.change ? { crew: next.crew, dates: changedDates(next.crew, calendarOf(next.crew.caseId), next.change) } : null)
  }

  function shift(start: ShiftStart) {
    setChoice(null)
    setShifting(start)
  }

  function shifted() {
    setProposed(null)
    reload()
    untold.reload()
  }

  function stopShifting() {
    setShifting(null)
    setProposed(null)
  }

  function moved(crew: ScheduledCrew, saved?: CrewAssignment) {
    if (saved) {
      const latest = { ...crew, ...saved }
      setChoice((current) => current && { ...current, shown: { crew: latest } })
      setAssignments((current) => current?.map((visit) => (visit.id === crew.id ? latest : visit)) ?? null)
    }
    setProposed(null)
    reload()
  }

  const away = daysAway.value ?? []
  const awayShown = away.filter(({ startsOn, endsOn }) => startsOn <= to && endsOn >= from).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const board = { rows, dates, today, clashes, away, shownDay, onOpen: open }
  const shown = choice?.shown

  return (
    <main className="page page--with-bar page--wide">
      <PageHeader
        title="工班行程"
        backTo="/"
        actions={
          <>
            <Link className="button button--quiet button--small" to={halfYearPath()} aria-label="接下來半年">
              半年
            </Link>
            <Link className="button button--quiet button--small" to="/crews" aria-label="師傅通訊錄">
              通訊錄
            </Link>
          </>
        }
      />
      <ErrorText message={error} />
      <div className="schedule-tools">
        <div className="schedule-views">
          <div className="segmented segmented--4" role="group" aria-label="看法">
            {views.map(({ key, label }) => (
              <button key={key} type="button" className={`segmented__option${view === key ? ' segmented__option--active' : ''}`} aria-pressed={view === key} onClick={() => show(key)}>
                {label}
              </button>
            ))}
          </div>
          <Link className="button button--secondary button--small" to={crewWeekPath}>
            傳下週行程
          </Link>
        </div>
        <div className="row">
          <button type="button" className="button button--secondary button--small" onClick={() => setFrom(addDays(from, -pageDays))}>
            ‹ 前兩週
          </button>
          <span className="muted">
            {formatDay(from)}～{formatDay(to)}
          </span>
          <button type="button" className="button button--secondary button--small" onClick={() => setFrom(addDays(from, pageDays))}>
            後兩週 ›
          </button>
          {onDesk && from !== today && (
            <button type="button" className="button button--quiet button--small" onClick={() => setFrom(today)}>
              回到今天
            </button>
          )}
        </div>
      </div>
      <ShiftPending
        notices={unfinishedNotices(untold.value)}
        onOpen={(notice, from) => {
          opener.current = from
          shift({ notice })
        }}
      />
      {untold.phase === 'failed' && <LoadRetryNotice text={shiftNoticesFailed} onRetry={untold.reload} />}
      {awayShown.length > 0 && (
        <Link className="schedule-away" to={daysAwayPath}>
          你不在：{awayShown.map(({ startsOn, endsOn }) => formatDayRange(startsOn, endsOn)).join('、')} ›
        </Link>
      )}
      {daysAway.phase === 'failed' && <LoadRetryNotice text="你不在的日子沒載入，行程上看不到。" onRetry={daysAway.reload} />}
      <ClashNotice clashes={clashes} onShow={onBoard ? showDay : undefined} />
      {onBoard && sitesFailed && <LoadRetryNotice text="工地沒載入完，還沒排人的工地和不能施工的日子可能沒列出來。" onRetry={reload} />}
      {deliveriesFailed && <LoadRetryNotice text="材料到貨沒載入完，到貨的日子可能沒列出來。" onRetry={reload} />}
      {shownCrews && !onBoard && <ScheduleDayList dates={dates} today={today} assignments={shownCrews} appointments={appointments} deliveries={deliveries} clashes={clashes} away={away} />}
      {assignments && onBoard && (sites || sitesFailed) && (rows.length > 0 ? (
        onDesk ? (
          <Suspense fallback={<ScheduleBoard {...board} />}>
            <DeskBoard {...board} crews={assignments} calendarOf={calendarOf} proposed={proposed} openCrewId={shown && 'crew' in shown ? shown.crew.id : undefined} />
          </Suspense>
        ) : (
          <ScheduleBoard {...board} />
        )
      ) : (
        <p className="empty">這{onDesk ? '四' : '兩'}週沒有施工中的工地。到案件的「工地 → 工班排程」安排進場日。</p>
      ))}
      {daysAway.phase === 'ready' && awayShown.length === 0 && (
        <Link className="button button--quiet" to={daysAwayPath}>
          我不在的日子 ›
        </Link>
      )}
      {shown && 'crew' in shown && (
        <VisitSheet key={choice?.opened} beside={onDesk} title={[shown.crew.trade, shown.crew.crewName].filter(Boolean).join('・')} opener={opener} onClose={close}>
          <CrewVisitDetails
            crew={{ ...shown.crew, phoneAgreements: assignments?.find(({ id }) => id === shown.crew.id)?.phoneAgreements }}
            calendar={calendarOf(shown.crew.caseId)}
            clashes={clashes.filter((clash) => clash.crews.some((crew) => crew.id === shown.crew.id))}
            today={today}
            onMoved={(saved) => moved(shown.crew, saved)}
            onAgreed={reload}
            onShift={(target) => shift({ target })}
            desk={onDesk ? { start: shown.change, onPropose: (dates) => setProposed(dates && { crew: shown.crew, dates }) } : undefined}
          />
        </VisitSheet>
      )}
      {shown && 'appointment' in shown && (
        <VisitSheet key={choice?.opened} beside={onDesk} title={shown.appointment.intakeId ? '新客見面' : '業主到場'} opener={opener} onClose={close}>
          <AppointmentList appointments={[shown.appointment]} />
        </VisitSheet>
      )}
      {shown && 'orders' in shown && (
        <VisitSheet key={choice?.opened} beside={onDesk} title="材料到貨" opener={opener} onClose={close}>
          <p className="visit-sheet__dates">{formatDay(shown.orders[0].expectedOn)}</p>
          <DeliveryList orders={shown.orders} today={today} />
        </VisitSheet>
      )}
      {shifting && (
        <Suspense fallback={null}>
          <ShiftSheet start={shifting} today={today} opener={opener} onChanged={shifted} onTold={untold.reload} onClose={stopShifting} />
        </Suspense>
      )}
      <AppNav />
    </main>
  )
}

export default SchedulePage
