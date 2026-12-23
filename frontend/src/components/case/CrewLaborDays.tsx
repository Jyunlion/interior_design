import { useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { api } from '../../api/client.ts'
import type { CrewAssignment, CrewLaborDay } from '../../api/types.ts'
import { designerLaborLine, maxLaborNote, maxLaborWorkers, parseWorkers } from '../../lib/crewLabor.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { monthDay } from '../../lib/moneyLineState.ts'
import ErrorText from '../ErrorText.tsx'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

type EditorProps = {
  initial?: CrewLaborDay
  onSave: (workOn: string, workers: number, note: string) => Promise<boolean>
  onCancel: () => void
}

function LaborDayEditor({ initial, onSave, onCancel }: EditorProps) {
  const [workOn, setWorkOn] = useState(initial?.workOn ?? todayInTaipei())
  const [workers, setWorkers] = useState(initial ? String(initial.workers) : '1')
  const [note, setNote] = useState(initial?.note ?? '')
  const [busy, setBusy] = useState(false)
  const parsed = parseWorkers(workers)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (parsed === null || !workOn) {
      return
    }
    setBusy(true)
    const saved = await onSave(workOn, parsed, note.trim())
    setBusy(false)
    if (saved) {
      onCancel()
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit} aria-label={initial ? `改 ${monthDay(initial.workOn)} 出工` : '補一天出工'}>
      <div className="grid-2">
        {initial ? (
          <p className="field">
            <span>日期</span>
            <strong>{monthDay(initial.workOn)}</strong>
          </p>
        ) : (
          <label className="field">
            <span>日期</span>
            <input className="input" type="date" max={todayInTaipei()} value={workOn} onChange={(e) => setWorkOn(e.target.value)} />
          </label>
        )}
        <label className="field">
          <span>出工人數</span>
          <input className="input" inputMode="numeric" value={workers} onChange={(e) => setWorkers(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>備註（選填）</span>
        <input className="input" value={note} maxLength={maxLaborNote} onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorText message={parsed === null ? `人數請填 1 到 ${maxLaborWorkers} 的整數` : ''} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || parsed === null || !workOn}>
          儲存
        </button>
      </div>
    </form>
  )
}

function dayOrigin(day: CrewLaborDay): string {
  if (!day.reportedBy) {
    return '設計師補登'
  }
  return day.correctedAt ? `${day.reportedBy}回報・設計師改過` : `${day.reportedBy}回報`
}

function CrewLaborDays({ assignment, run }: { assignment: CrewAssignment; run: Run }) {
  const [editing, setEditing] = useState<string | null>(null)
  if (!assignment.dayRate) {
    return null
  }
  const days = assignment.laborDays ?? []
  const line = designerLaborLine(assignment.dayRate, days, assignment.chargedPay ?? assignment.claimedPay)
  const save = (workOn: string, workers: number, note: string) => run(() => api.setCrewLaborDay(assignment.id, workOn, { workers, note }))

  return (
    <div className="crew-row__pay-line">
      <p className={line.over ? 'notice notice--warning' : 'muted'}>{line.text}</p>
      <details className="crew-labor-days">
        <summary>出工紀錄（{days.length} 天）</summary>
        <ul className="group">
          {days.map((day) => (
            <li key={day.workOn} className="group__item">
              {editing === day.workOn ? (
                <LaborDayEditor initial={day} onSave={save} onCancel={() => setEditing(null)} />
              ) : (
                <>
                  <div className="row">
                    <span>
                      {monthDay(day.workOn)} <strong>{day.workers} 人</strong>
                    </span>
                    <span className="muted">{dayOrigin(day)}</span>
                  </div>
                  {day.note && <p className="pre-wrap">{day.note}</p>}
                  <div className="button-row">
                    <button type="button" className="button button--quiet button--small" aria-label={`改 ${monthDay(day.workOn)} 出工`} onClick={() => setEditing(day.workOn)}>
                      改
                    </button>
                    <ProposalDelete
                      label={`${monthDay(day.workOn)} 出工`}
                      action="刪除"
                      actionLabel={`刪除 ${monthDay(day.workOn)} 出工`}
                      consequence={`${day.reportedBy ? `這是${day.reportedBy}回報的，` : ''}工錢會少算這一天。`}
                      onDelete={deleteThenReload(run, () => api.deleteCrewLaborDay(assignment.id, day.workOn))}
                    />
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        {editing === '' ? (
          <LaborDayEditor onSave={save} onCancel={() => setEditing(null)} />
        ) : (
          <button type="button" className="button button--secondary button--small" onClick={() => setEditing('')}>
            補一天
          </button>
        )}
      </details>
    </div>
  )
}

export default CrewLaborDays
