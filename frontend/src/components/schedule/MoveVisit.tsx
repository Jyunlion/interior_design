import { useState } from 'react'
import { rememberDatesTold } from '../../api/crewWeek.ts'
import { crewShiftApi } from '../../api/crewShift.ts'
import type { CrewAssignment, ScheduledCrew, WorkCalendar } from '../../api/types.ts'
import { canShiftLater, type ShiftTarget } from '../../lib/crewShift.ts'
import { type CrewNews, crewNewsMessage, crewNewsTitle, newsAfterSaving } from '../../lib/crewChanges.ts'
import { sameDates } from '../../lib/crewDateChange.ts'
import { rescheduleConflictNotice } from '../../lib/crews.ts'
import type { VisitDates } from '../../lib/scheduleBoard.ts'
import { canChange, changedDates, isAllowed, isChanged, unchanged, type VisitChange, type VisitEdge } from '../../lib/scheduleDrag.ts'
import { shareUrl } from '../../lib/share.ts'
import { siteOverlapText } from '../../lib/siteOverlap.ts'
import { useBookingConflicts } from '../../lib/useBookingConflicts.ts'
import { useSettledLoad } from '../../lib/useSettledLoad.ts'
import ErrorText from '../ErrorText.tsx'
import LookupNote from '../LookupNote.tsx'
import ShareActions from '../ShareActions.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { visitsApi } from '../../api/visits.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDayRange } from '../../lib/dateText.ts'

export type DeskChange = { start?: VisitChange; onPropose: (dates: VisitDates | null) => void }

type Props = { crew: ScheduledCrew; calendar?: WorkCalendar; today: string; onMoved: (saved?: CrewAssignment) => void; onShift: (target: ShiftTarget) => void; desk?: DeskChange }

type Moved = { dates: VisitDates; news: CrewNews | null; before: CrewAssignment; undoKey?: string }

const steps: Record<VisitEdge, { less: string; more: string }> = {
  moved: { less: '提早一天', more: '延後一天' },
  extended: { less: '少做一天', more: '多做一天' },
}

function MoveVisit({ crew, calendar, today, onMoved, onShift, desk }: Props) {
  const [change, setChange] = useState(desk?.start ?? unchanged)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moved, setMoved] = useState<Moved | null>(null)
  const [restored, setRestored] = useState(false)
  const allowed = canChange(crew, today)
  const edges: VisitEdge[] = !allowed.moved ? ['extended'] : desk ? ['moved', 'extended'] : ['moved']
  const dates = changedDates(crew, calendar, change)
  const changed = isChanged(change)
  const later = change.moved > 0 || change.extended > 0
  const conflicts = useBookingConflicts({ crewName: changed ? crew.crewName : '', ...dates, sundayWork: crew.sundayWork }, calendar, crew.id)
  const siblings = useSettledLoad(changed ? `site-visits:${crew.id}` : null, () => casePageApi.listCaseSchedule(crew.caseId))
  const shiftable = (later && siblings.phase === 'failed') || canShiftLater(siblings.value ?? [], crew, dates, calendar, today)
  const alongside = changed ? siteOverlapText(siblings.value ?? [], { ...crew, ...dates }, calendar) : ''
  const checking = conflicts.phase === 'loading' || siblings.phase === 'loading'

  function step(edge: VisitEdge, by: number) {
    const next = { ...change, [edge]: change[edge] + by }
    setChange(next)
    setRestored(false)
    desk?.onPropose(isChanged(next) ? changedDates(crew, calendar, next) : null)
  }

  const stops = (edge: VisitEdge, by: number) => busy || !isAllowed(crew, calendar, { ...change, [edge]: change[edge] + by }, today)

  async function save() {
    setBusy(true)
    setError('')
    try {
      const fresh = (await casePageApi.listCaseSchedule(crew.caseId)).find((visit) => visit.id === crew.id)
      if (!fresh || !sameDates(fresh, crew) || fresh.doneAt !== null || fresh.reschedule !== null) {
        setError('這筆排程剛剛改過，還沒存。關閉後再看一次最新的日期。')
        onMoved()
        return
      }
      const saved = await visitsApi.updateCrewAssignment(crew.id, { ...fresh, ...dates })
      setMoved({ dates, news: newsAfterSaving(fresh, saved), before: fresh, undoKey: saved.undoKey })
      onMoved(saved)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function undo({ before }: Moved, key: string) {
    setBusy(true)
    setError('')
    try {
      await crewShiftApi.undo(crew.caseId, key)
      setMoved(null)
      setChange(unchanged)
      setRestored(true)
      onMoved(before)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (moved) {
    const { undoKey } = moved
    return (
      <>
        <p className="notice notice--done notice--action" role="status">
          <span>✓ 已改到 {formatDayRange(moved.dates.startsOn, moved.dates.endsOn)}</span>
          {undoKey && (
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void undo(moved, undoKey)}>
              復原
            </button>
          )}
        </p>
        <ErrorText message={error} />
        {moved.news ? (
          <ShareActions
            token={moved.news.token}
            title={crewNewsTitle(moved.news)}
            previewLabel="預覽師傅畫面"
            message={crewNewsMessage(moved.news, shareUrl(moved.news.token))}
            onShared={() => {
              rememberDatesTold({ id: crew.id, ...moved.dates })
              setMoved({ ...moved, undoKey: undefined })
            }}
          />
        ) : (
          <p className="muted">{moved.before.dateChange ? '師傅知道的就是這個日期，不用再傳。' : '還沒告訴過師傅日期，到這筆排程按「傳給師傅」。'}</p>
        )}
      </>
    )
  }

  return (
    <div className="visit-move stack" role="group" aria-label="改日期">
      {restored && (
        <p className="notice notice--done" role="status">
          ✓ 已改回 {formatDayRange(crew.startsOn, crew.endsOn)}
        </p>
      )}
      {edges.map((edge) => (
        <div key={edge} className="button-row button-row--split">
          <button type="button" className="button button--secondary button--small" disabled={stops(edge, -1)} onClick={() => step(edge, -1)}>
            {steps[edge].less}
          </button>
          <button type="button" className="button button--secondary button--small" disabled={stops(edge, 1)} onClick={() => step(edge, 1)}>
            {steps[edge].more}
          </button>
        </div>
      ))}
      {changed && (
        <>
          <p role="status">
            改到 <strong>{formatDayRange(dates.startsOn, dates.endsOn)}</strong>
          </p>
          {crew.confirmedAt && <p className="hint">師傅要重新確認進場。</p>}
          <LookupNote need={conflicts} loading="正在查這位師傅有沒有撞期…" failed="沒查到這位師傅那幾天有沒有別的工地。" />
          {conflicts.conflicts.length > 0 && (
            <p className="notice notice--danger" role="alert">
              {rescheduleConflictNotice(crew.crewName, conflicts.conflicts).replace('再採用', '再存')}
            </p>
          )}
          <LookupNote need={siblings} failed="沒查到同一個工地那幾天還有誰。" />
          {alongside && <p className="notice notice--warning" role="status">同一個工地還有：{alongside}</p>}
          <button type="button" className="button button--primary button--block" disabled={busy || checking} aria-busy={busy || checking} onClick={() => void save()}>
            {busy || checking ? '處理中…' : '儲存新日期'}
          </button>
          {shiftable && (
            <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => onShift({ visit: crew, dates })}>
              後面的一起順延
            </button>
          )}
        </>
      )}
      <ErrorText message={error} />
    </div>
  )
}

export default MoveVisit
