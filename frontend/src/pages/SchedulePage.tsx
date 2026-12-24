import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Appointment, CrewAssignment, OpenMaterialOrder, ScheduledCrew, ScheduleSite } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import AppointmentList from '../components/AppointmentList.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ClashNotice from '../components/schedule/ClashNotice.tsx'
import CrewVisitDetails from '../components/schedule/CrewVisitDetails.tsx'
import DeliveryList from '../components/schedule/DeliveryList.tsx'
import { ShiftSheet } from '../components/schedule/lazyShift.ts'
import ScheduleBoard, { type BoardChoice } from '../components/schedule/ScheduleBoard.tsx'
import ScheduleDayList from '../components/schedule/ScheduleDayList.tsx'
import ShiftPending from '../components/schedule/ShiftPending.tsx'
import type { ShiftStart } from '../components/schedule/ShiftSheet.tsx'
import VisitSheet from '../components/schedule/VisitSheet.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { boardDates, boardRows, crewClashes } from '../lib/scheduleBoard.ts'
import { addDays, formatDay } from '../lib/schedule.ts'
import { rememberScheduleView, rememberedScheduleView, type ScheduleView } from '../lib/scheduleView.ts'
import { keptShiftNotices } from '../lib/shiftNotices.ts'

const spanDays = 14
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
  const [choice, setChoice] = useState<BoardChoice | null>(null)
  const [shifting, setShifting] = useState<ShiftStart | null>(null)
  const [untold, setUntold] = useState(keptShiftNotices)
  const [shownDay, setShownDay] = useState<{ day: string } | null>(null)
  const [error, setError] = useState('')
  const opener = useRef<HTMLElement>(null)
  const to = addDays(from, spanDays - 1)
  const onBoard = view === 'board'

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
      .listSchedule(from, to)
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
  }, [from, to, reads])

  useEffect(() => {
    let current = true
    api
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
    api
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
  const close = useCallback(() => setChoice(null), [])
  const dates = useMemo(() => boardDates(from, spanDays), [from])
  const clashes = useMemo(() => crewClashes(assignments ?? [], dates, today), [assignments, dates, today])
  const rows = useMemo(
    () => (onBoard && assignments ? boardRows({ from, today, days: spanDays, sites: sites ?? [], crews: assignments, appointments, deliveries, clashes }) : []),
    [onBoard, assignments, from, today, sites, appointments, deliveries, clashes],
  )

  function show(next: ScheduleView) {
    setView(next)
    rememberScheduleView(next)
  }

  function open(next: BoardChoice, from: HTMLElement) {
    opener.current = from
    setChoice(next)
  }

  function shift(start: ShiftStart) {
    setChoice(null)
    setShifting(start)
  }

  function stopShifting() {
    setShifting(null)
    setUntold(keptShiftNotices())
  }

  function moved(crew: ScheduledCrew, saved?: CrewAssignment) {
    if (saved) {
      setChoice({ crew: { ...crew, ...saved } })
    }
    reload()
  }

  return (
    <main className="page page--with-bar">
      <PageHeader
        title="工班行程"
        backTo="/"
        actions={
          <Link className="button button--quiet button--small" to="/crews">
            師傅通訊錄
          </Link>
        }
      />
      <ErrorText message={error} />
      <div className="segmented segmented--4" role="group" aria-label="看法">
        {views.map(({ key, label }) => (
          <button key={key} type="button" className={`segmented__option${view === key ? ' segmented__option--active' : ''}`} aria-pressed={view === key} onClick={() => show(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" className="button button--secondary button--small" onClick={() => setFrom(addDays(from, -spanDays))}>
          ‹ 前兩週
        </button>
        <span className="muted">
          {formatDay(from)}～{formatDay(to)}
        </span>
        <button type="button" className="button button--secondary button--small" onClick={() => setFrom(addDays(from, spanDays))}>
          後兩週 ›
        </button>
      </div>
      <ShiftPending
        notices={untold}
        onOpen={(notice, from) => {
          opener.current = from
          shift({ notice })
        }}
      />
      <ClashNotice clashes={clashes} onShow={onBoard ? (day) => setShownDay({ day }) : undefined} />
      {onBoard && sitesFailed && <LoadRetryNotice text="工地沒載入完，還沒排人的工地和不能施工的日子可能沒列出來。" onRetry={reload} />}
      {deliveriesFailed && <LoadRetryNotice text="材料到貨沒載入完，到貨的日子可能沒列出來。" onRetry={reload} />}
      {assignments && !onBoard && <ScheduleDayList dates={dates} today={today} assignments={assignments} appointments={appointments} deliveries={deliveries} clashes={clashes} />}
      {assignments && onBoard && (sites || sitesFailed) && (rows.length > 0 ? (
        <ScheduleBoard rows={rows} dates={dates} today={today} clashes={clashes} shownDay={shownDay} onOpen={open} />
      ) : (
        <p className="empty">這兩週沒有施工中的工地。到案件的「工地 → 工班排程」安排進場日。</p>
      ))}
      {choice && 'crew' in choice && (
        <VisitSheet title={[choice.crew.trade, choice.crew.crewName].filter(Boolean).join('・')} opener={opener} onClose={close}>
          <CrewVisitDetails
            crew={choice.crew}
            calendar={sites?.find((site) => site.caseId === choice.crew.caseId)?.workCalendar}
            clashes={clashes.filter((clash) => clash.crews.some((crew) => crew.id === choice.crew.id))}
            today={today}
            onMoved={(saved) => moved(choice.crew, saved)}
            onShift={(target) => shift({ target })}
          />
        </VisitSheet>
      )}
      {choice && 'appointment' in choice && (
        <VisitSheet title={choice.appointment.intakeId ? '新客見面' : '業主到場'} opener={opener} onClose={close}>
          <AppointmentList appointments={[choice.appointment]} />
        </VisitSheet>
      )}
      {choice && 'orders' in choice && (
        <VisitSheet title="材料到貨" opener={opener} onClose={close}>
          <p className="visit-sheet__dates">{formatDay(choice.orders[0].expectedOn)}</p>
          <DeliveryList orders={choice.orders} today={today} />
        </VisitSheet>
      )}
      {shifting && (
        <Suspense fallback={null}>
          <ShiftSheet start={shifting} today={today} opener={opener} onChanged={reload} onClose={stopShifting} />
        </Suspense>
      )}
      <AppNav />
    </main>
  )
}

export default SchedulePage
