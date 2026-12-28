import { useState } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import type { CrewAssignment, CrewLaborDay } from '../../api/types.ts'
import { designerLaborLine, maxLaborNote, maxLaborWorkers, parseWorkers } from '../../lib/crewLabor.ts'
import { laborDayLeaveText } from '../../lib/leaveSite.ts'
import { monthDay } from '../../lib/dateText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import RowEditor from '../RowEditor.tsx'
import { visitsApi } from '../../api/visits.ts'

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

  async function store(): Promise<boolean> {
    if (parsed === null || !workOn) {
      return false
    }
    setBusy(true)
    const saved = await onSave(workOn, parsed, note.trim())
    setBusy(false)
    if (saved) {
      onCancel()
    }
    return saved
  }

  const { form, submit } = useKeepTyping({
    value: [workOn, workers, note],
    what: `${workOn ? monthDay(workOn) : ''} 出工`.trim(),
    save: store,
    undo: initial && (() => onSave(initial.workOn, initial.workers, initial.note)),
  })

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={initial ? `改 ${monthDay(initial.workOn)} 出工` : '補一天出工'}>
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
  const rows = useRowEditors()
  if (!assignment.dayRate) {
    return null
  }
  const days = assignment.laborDays ?? []
  const line = designerLaborLine(assignment.dayRate, days, assignment.chargedPay ?? assignment.claimedPay, assignment.directPay)
  const save = (workOn: string, workers: number, note: string) => run(() => visitsApi.setCrewLaborDay(assignment.id, workOn, { workers, note }))

  return (
    <div className="crew-row__pay-line">
      <p className={line.over ? 'notice notice--warning' : 'muted'}>{line.text}</p>
      <details className="crew-labor-days">
        <summary>出工紀錄（{days.length} 天）</summary>
        <ul className="group">
          {days.map((day) => (
            <li key={day.workOn} className="group__item">
              {rows.isOpen(day.workOn) ? (
                <RowEditor rows={rows} row={day.workOn}>
                  <LaborDayEditor initial={day} onSave={save} onCancel={() => rows.close(day.workOn)} />
                </RowEditor>
              ) : (
                <>
                  <div className="row">
                    <span>
                      {monthDay(day.workOn)} <strong>{day.workers} 人</strong>
                    </span>
                    <span className="muted">{dayOrigin(day)}</span>
                  </div>
                  {day.leave && <p className="muted">{laborDayLeaveText(day)}</p>}
                  {day.note && <p className="pre-wrap">{day.note}</p>}
                  <div className="button-row">
                    <button type="button" className="button button--quiet button--small" aria-label={`改 ${monthDay(day.workOn)} 出工`} onClick={() => rows.open(day.workOn)}>
                      改
                    </button>
                    <ProposalDelete
                      label={`${monthDay(day.workOn)} 出工`}
                      action="刪除"
                      actionLabel={`刪除 ${monthDay(day.workOn)} 出工`}
                      consequence={`${day.reportedBy ? `這是${day.reportedBy}回報的，` : ''}工錢會少算這一天。`}
                      onDelete={deleteThenReload(run, () => visitsApi.deleteCrewLaborDay(assignment.id, day.workOn))}
                    />
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        <RowEditor rows={rows} row="new">
          <LaborDayEditor onSave={save} onCancel={() => rows.close('new')} />
        </RowEditor>
        {!rows.isOpen('new') && (
          <button type="button" className="button button--secondary button--small" onClick={() => rows.open('new')}>
            補一天
          </button>
        )}
      </details>
    </div>
  )
}

export default CrewLaborDays
