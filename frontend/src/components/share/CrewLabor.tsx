import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ShareCrew, ShareCrewLabor } from '../../api/types.ts'
import { laborDayLabel, laborReportDates, laborTotals, maxLaborNote, maxLaborWorkers } from '../../lib/crewLabor.ts'
import { formatMoney, todayInTaipei } from '../../lib/format.ts'
import { monthDay } from '../../lib/moneyLineState.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'

function reportedOn(labor: ShareCrewLabor, workOn: string) {
  return labor.days.find((day) => day.workOn === workOn)
}

function CrewLabor({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const labor = crew.labor
  const today = todayInTaipei()
  const reportDates = laborReportDates(today, crew.startsOn)
  const [workOn, setWorkOn] = useState(reportDates[0] ?? today)
  const existing = labor ? reportedOn(labor, workOn) : undefined
  const [workers, setWorkers] = useState(existing?.workers ?? 1)
  const [note, setNote] = useState(existing?.note ?? '')
  const signer = useSignerField()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!labor) {
    return null
  }
  const totals = laborTotals(labor.dayRate, labor.days)
  const dayLabel = laborDayLabel(workOn, today)

  function pickDay(day: string) {
    const reported = labor && reportedOn(labor, day)
    setWorkOn(day)
    setWorkers(reported?.workers ?? 1)
    setNote(reported?.note ?? '')
    setError('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const name = signer.name.trim()
    if (!name) {
      setError(missingNameError(signer))
      return
    }
    setBusy(true)
    try {
      const view = await api.reportCrewLaborDay(token, { name, workOn, workers, note: note.trim() })
      signer.remember(name)
      setError('')
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="stack card crew-labor no-print" aria-label="出工回報">
      <div className="row">
        <h2>出工回報</h2>
        <span className="muted">點工 每工 {formatMoney(labor.dayRate)}</span>
      </div>
      <p className="crew-labor__total">
        已出工 {totals.days} 天・共 <strong>{totals.workerDays}</strong> 工・應計 <strong>{formatMoney(totals.payable)}</strong>
      </p>
      {reportDates.length === 0 ? (
        <p className="hint">進場日 {monthDay(crew.startsOn)} 起才能回報出工。</p>
      ) : (
        <form className="stack" onSubmit={handleSubmit} aria-label="回報出工人數">
          <div className="chip-row" role="group" aria-label="哪一天">
            {reportDates.map((day) => {
              const reported = reportedOn(labor, day)
              return (
                <button key={day} type="button" className={`chip-link${day === workOn ? ' chip-link--active' : ''}`} aria-pressed={day === workOn} onClick={() => pickDay(day)}>
                  {laborDayLabel(day, today)}
                  {reported && ` ✓${reported.workers}`}
                </button>
              )
            })}
          </div>
          <div className="crew-labor__stepper" role="group" aria-label="出工人數">
            <button type="button" className="button button--secondary" aria-label="少一人" disabled={workers <= 1} onClick={() => setWorkers(workers - 1)}>
              －
            </button>
            <output className="crew-labor__count" aria-live="polite">
              {workers} 人
            </output>
            <button type="button" className="button button--secondary" aria-label="多一人" disabled={workers >= maxLaborWorkers} onClick={() => setWorkers(workers + 1)}>
              ＋
            </button>
          </div>
          <label className="field">
            <span>備註（選填）</span>
            <input className="input" value={note} maxLength={maxLaborNote} onChange={(e) => setNote(e.target.value)} placeholder="例：做半天下雨收工、多帶一個小工" />
          </label>
          <SignerNameField field={signer} />
          <ErrorText message={error} />
          <button type="submit" className="button button--primary button--large" disabled={busy}>
            {existing ? `${dayLabel}改成 ${workers} 人` : `回報${dayLabel}出工 ${workers} 人`}
          </button>
          <p className="hint">一人做一天算一工。報錯可以重報同一天；更早的日子請 LINE 設計師改。</p>
        </form>
      )}
      {labor.days.length > 0 && (
        <ul className="group crew-labor__days" aria-label="已回報的出工">
          {labor.days.map((day) => (
            <li key={day.workOn} className="group__item row">
              <span>
                {laborDayLabel(day.workOn, today)} <strong>{day.workers} 人</strong>
              </span>
              {day.note && <span className="muted">{day.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default CrewLabor
