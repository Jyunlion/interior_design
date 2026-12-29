import { useState, type FormEvent } from 'react'
import type { ShareCrew, ShareCrewLabor } from '../../api/types.ts'
import { laborDayLabel, laborReportDates, laborTotals, maxLaborNote } from '../../lib/crewLabor.ts'
import { monthDay } from '../../lib/dateText.ts'
import { unbrokenMoney, todayInTaipei } from '../../lib/format.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import ErrorText from '../ErrorText.tsx'
import LaborStepper from './LaborStepper.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'

function reportedOn(labor: ShareCrewLabor, workOn: string) {
  return labor.days.find((day) => day.workOn === workOn)
}

function CrewLabor({ token, crew, main = true, onUpdated }: UpdateProps & { crew: ShareCrew; main?: boolean }) {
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
  const reportedDone = crew.doneAt !== null
  if (!labor || (reportedDone && reportDates.length === 0 && labor.days.length === 0)) {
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
      const view = await crewShareApi.reportCrewLaborDay(token, { name, workOn, workers, note: note.trim() })
      signer.remember(name)
      setError('')
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const body = (
    <>
      {reportDates.length === 0 ? (
        !reportedDone && <p className="hint">進場日 {monthDay(crew.startsOn)} 起才能回報出工。</p>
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
          <LaborStepper workers={workers} onChange={setWorkers} />
          <label className="field">
            <span>備註（選填）</span>
            <input className="input" value={note} maxLength={maxLaborNote} onChange={(e) => setNote(e.target.value)} placeholder="例：做半天下雨收工、多帶一個小工" />
          </label>
          <SignerNameField field={signer} />
          <ErrorText message={error} />
          <button type="submit" className="button button--primary button--large" disabled={busy}>
            {existing ? `${dayLabel}改成 ${workers} 人` : `回報${dayLabel}出工 ${workers} 人`}
          </button>
          <p className="hint">一人做一天算一工。報錯可以重報；更早的日子請 LINE 設計師改。</p>
        </form>
      )}
      <p className="crew-labor__total">
        已出工 {totals.days} 天・共 <strong>{totals.workerDays}</strong> 工・應計 <strong>{unbrokenMoney(totals.payable)}</strong>
      </p>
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
    </>
  )
  if (!main) {
    return (
      <ShareFold icon={<CrewIcon shape="labor" />} id="crew-labor-title" title="出工回報" meta={`共 ${totals.workerDays} 工・應計 ${unbrokenMoney(totals.payable)}`} className="crew-labor no-print">
        {body}
      </ShareFold>
    )
  }
  return (
    <section className="stack card crew-labor no-print" aria-label="出工回報">
      <div className="row">
        <h2>出工回報</h2>
        <span className="muted">點工 每工 {unbrokenMoney(labor.dayRate)}</span>
      </div>
      {body}
    </section>
  )
}

export default CrewLabor
