import { type RefObject, useRef, useState } from 'react'
import { api } from '../../api/client.ts'
import { scheduleDraftApi } from '../../api/scheduleDraft.ts'
import type { Case, CrewAssignment, CrewContact, DraftTrade, PhotoList, ScheduleDraftResult, ScheduledCrew, CrewTrack, WorkStandardList } from '../../api/types.ts'
import { shortRange } from '../../lib/crewDateChange.ts'
import { bookingConflicts, contactForPayee } from '../../lib/crews.ts'
import { type DraftPlan, draftPlan, type DraftRow, draftRows, draftVisits, finishFit, firstDraftDay, maxDraftDays, moveRow, type PlannedRow } from '../../lib/scheduleDraft.ts'
import { siteOverlapText } from '../../lib/siteOverlap.ts'
import { differs, useGuardedClose, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { allOf, type Needed, useLoaded } from '../../lib/useLoaded.ts'
import { useSettledLoad } from '../../lib/useSettledLoad.ts'
import CrewGlance from '../crews/CrewGlance.tsx'
import CountStepper from '../CountStepper.tsx'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import LookupNote from '../LookupNote.tsx'
import VisitSheet from './VisitSheet.tsx'
import '../../styles/schedule-draft.css'
import { errorMessage } from '../../api/request.ts'
import { formatDay, addDays, formatDayRange } from '../../lib/dateText.ts'
import TradeIcon from '../TradeIcon.tsx'

type Saved = { photoLists: PhotoList[]; workStandards: WorkStandardList[]; listedElsewhere: string[] }

type Props = {
  caseData: Pick<Case, 'id' | 'startOn' | 'finishOn' | 'workCalendar'>
  visits: CrewAssignment[]
  contacts: CrewContact[]
  saved: Saved
  needs: Needed[]
  today: string
  opener: RefObject<HTMLElement | null>
  onCreated: (result: ScheduleDraftResult) => void
  onClose: () => void
}

const title = '依報價排初稿'
const longestLookup = 62

async function bookedBetween(from: string, to: string): Promise<ScheduledCrew[]> {
  const starts: string[] = []
  for (let day = from; day <= to; day = addDays(day, longestLookup)) {
    starts.push(day)
  }
  const parts = await Promise.all(starts.map((day) => api.listSchedule(day, [addDays(day, longestLookup - 1), to].sort()[0])))
  return [...new Map(parts.flat().map((visit) => [visit.id, visit])).values()]
}

function DraftSheet(props: Props) {
  const { caseData, opener, onClose } = props
  const typing = useRef<HTMLDivElement>(null)
  const close = useGuardedClose(typing, onClose)
  const draft = useLoaded(`schedule-draft:${caseData.id}`, () => scheduleDraftApi.propose(caseData.id))
  return (
    <VisitSheet title={title} opener={opener} onClose={close} tall>
      {draft.value ? <DraftForm {...props} trades={draft.value.trades} typing={typing} /> : draft.phase === 'failed' ? <LoadRetryNotice text={draft.error} onRetry={draft.reload} /> : <p className="muted">正在排日期…</p>}
    </VisitSheet>
  )
}

function DraftForm({ caseData, visits, contacts, saved, needs, today, trades, typing, onCreated }: Props & { trades: DraftTrade[]; typing: RefObject<HTMLDivElement | null> }) {
  const calendar = caseData.workCalendar
  const [opened] = useState(() => ({ rows: draftRows(trades), startsOn: firstDraftDay(calendar, today, caseData.startOn, visits) }))
  const [rows, setRows] = useState(opened.rows)
  const [startsOn, setStartsOn] = useState(opened.startsOn)
  const [open, setOpen] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const plan: DraftPlan = startsOn ? draftPlan(rows, startsOn, calendar) : { rows: [], endsOn: '', workDays: 0 }
  const left = rows.filter((row) => row.left)
  const fit = finishFit(plan.endsOn, caseData.finishOn, calendar)
  const booked = useSettledLoad(plan.rows.some(({ crewName }) => crewName) ? `draft-bookings:${plan.rows[0].startsOn}:${plan.endsOn}` : null, () => bookedBetween(plan.rows[0].startsOn, plan.endsOn))
  const lists = allOf(needs)

  useUnsavedEdit({ dirty: differs({ rows, startsOn }, opened), what: '排程初稿', element: typing, notSent: true })

  const change = (trade: string, patch: Partial<DraftRow>) => setRows((current) => current.map((row) => (row.trade === trade ? { ...row, ...patch } : row)))

  async function create() {
    setSaving(true)
    setError('')
    try {
      onCreated(await scheduleDraftApi.create(caseData.id, { visits: draftVisits(plan.rows, saved) }))
    } catch (failure) {
      setError(errorMessage(failure))
      setSaving(false)
    }
  }

  if (trades.length === 0) {
    return <p className="empty">報價裡的工種都排好了。</p>
  }

  const clashOf = (row: PlannedRow) => [...new Set(bookingConflicts(booked.value ?? [], row, calendar).filter(({ caseId, doneAt }) => caseId !== caseData.id && doneAt === null).map(({ caseName }) => caseName))].join('、')
  const busy = saving || lists.phase === 'loading'

  return (
    <div ref={typing} className="draft">
      <label className="field">
        <span>第一組進場</span>
        <input className="input" type="date" min={today} value={startsOn} onChange={(event) => setStartsOn(event.target.value)} />
      </label>
      <ol className="group draft__rows" aria-label="工種和日期">
        {plan.rows.map((row, index) => (
          <DraftLine
            key={row.trade}
            row={row}
            trackOf={(name) => contactForPayee(contacts, name)?.track}
            total={plan.workDays}
            first={index === 0}
            last={index === plan.rows.length - 1}
            open={open === row.trade}
            clash={clashOf(row)}
            alongside={siteOverlapText(visits, row, calendar)}
            onToggle={() => setOpen(open === row.trade ? '' : row.trade)}
            onChange={(patch) => change(row.trade, patch)}
            onMove={(step) => setRows(moveRow(rows, row.trade, step))}
          />
        ))}
      </ol>
      {left.length > 0 && (
        <div className="draft__left" role="group" aria-label="這次不排">
          <span className="muted">這次不排</span>
          {left.map(({ trade }) => (
            <button key={trade} type="button" className="chip-link" aria-label={`${trade}排回來`} onClick={() => change(trade, { left: false })}>
              ＋ {trade}
            </button>
          ))}
        </div>
      )}
      <LookupNote need={booked} loading="正在查師傅有沒有撞期…" failed="沒查到師傅那幾天有沒有別的工地。" />
      <div className="draft__foot">
        {plan.endsOn && (
          <p className="draft__sum" role="status" aria-label="做到哪一天">
            <strong>做到 {formatDay(plan.endsOn)}</strong>
            <span>共 {plan.workDays} 個工作天</span>
            {fit && <span className={fit.late ? 'text-danger' : 'draft__fits'}>{fit.text}</span>}
          </p>
        )}
        <ErrorText message={error} />
        {lists.phase === 'failed' && <LoadRetryNotice text="施作規範或拍照清單沒載入完，還不能排進去。" onRetry={lists.reload} />}
        <button type="button" className="button button--primary button--block" disabled={busy || lists.phase === 'failed' || plan.rows.length === 0} aria-busy={busy} onClick={() => void create()}>
          {busy ? '處理中…' : `排進 ${plan.rows.length} 組`}
        </button>
        <p className="hint">不會通知師傅；業主的進度頁會看到日期。</p>
      </div>
    </div>
  )
}

type LineProps = {
  row: PlannedRow
  trackOf: (name: string) => CrewTrack | undefined
  total: number
  first: boolean
  last: boolean
  open: boolean
  clash: string
  alongside: string
  onToggle: () => void
  onChange: (patch: Partial<DraftRow>) => void
  onMove: (step: 1 | -1) => void
}

function DraftLine({ row, trackOf, total, first, last, open, clash, alongside, onToggle, onChange, onMove }: LineProps) {
  const { trade, days, crewName, crews, overlap, offset, room, pastWorks } = row
  return (
    <li className="draft-row" aria-label={trade}>
      <div className="draft-row__top">
        <button type="button" className="draft-row__main" aria-expanded={open} onClick={onToggle}>
          <span className="draft-row__who">
            <TradeIcon trade={trade} size="small" />
            <strong>{trade}</strong>
            {crewName && <span className="muted">・{crewName}</span>}
            <span aria-hidden="true" className="draft-row__more">{open ? '▴' : '▾'}</span>
          </span>
          <span className="draft-row__dates">{shortRange(row)}</span>
        </button>
        <CountStepper label={`${trade}天數`} count={days} unit="天" max={maxDraftDays} fewer={`${trade}少一天`} more={`${trade}多一天`} onChange={(next) => onChange({ days: next })} />
      </div>
      <span className="draft-row__track" aria-hidden="true">
        <span style={{ marginLeft: `${(offset / total) * 100}%`, width: `${(days / total) * 100}%` }} />
      </span>
      {clash && (
        <p className="text-danger">
          撞期：{crewName}那幾天也排在{clash}
        </p>
      )}
      {alongside && <p className="text-warning">同一個工地還有：{alongside}</p>}
      {open && (
        <div className="draft-row__more-fields stack">
          <p className="muted">
            {formatDayRange(row.startsOn, row.endsOn)}，天數{pastWorks > 0 ? `照你過去 ${pastWorks} 案` : '照工種和金額估'}
          </p>
          {crews.length > 0 && (
            <label className="field">
              <span>師傅</span>
              <select className="input" value={crewName} onChange={(event) => onChange({ crewName: event.target.value })}>
                <option value="">還沒決定</option>
                {crews.map(({ name, cases }) => (
                  <option key={name} value={name}>
                    {name}
                    {cases > 0 && `（做過 ${cases} 案）`}
                    {trackOf(name)?.lastMemo && `・${trackOf(name)?.lastMemo}`}
                  </option>
                ))}
              </select>
              <CrewGlance track={trackOf(crewName)} />
            </label>
          )}
          {!first && (
            <div className="draft-row__overlap">
              <span>和前面的重疊</span>
              <CountStepper label={`${trade}和前面的重疊`} count={overlap} min={0} unit="天" max={room} fewer={`${trade}少重疊一天`} more={`${trade}多重疊一天`} onChange={(next) => onChange({ overlap: next })} />
            </div>
          )}
          <div className="button-row">
            <button type="button" className="button button--secondary button--small" disabled={first} aria-label={`${trade}上移`} onClick={() => onMove(-1)}>
              ↑ 上移
            </button>
            <button type="button" className="button button--secondary button--small" disabled={last} aria-label={`${trade}下移`} onClick={() => onMove(1)}>
              ↓ 下移
            </button>
            <button type="button" className="button button--quiet button--small" aria-label={`${trade}這次不排`} onClick={() => onChange({ left: true })}>
              這次不排
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

export default DraftSheet
