import { useState } from 'react'
import { intakeApi } from '../../api/intakes.ts'
import type { ClientIntake } from '../../api/types.ts'
import { intakeTitle } from '../../lib/clientIntakes.ts'
import { todayInTaipei } from '../../lib/format.ts'
import AwayWarning from '../AwayWarning.tsx'
import ErrorText from '../ErrorText.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { intake: ClientIntake; onSaved: () => void; onCancel: () => void }

function MeetingForm({ intake, onSaved, onCancel }: Props) {
  const [day, setDay] = useState(intake.meetingOn || todayInTaipei())
  const [time, setTime] = useState(intake.meetingAt ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(meetingOn: string, meetingAt: string): Promise<boolean> {
    setBusy(true)
    try {
      await intakeApi.setMeeting(intake.id, { meetingOn, meetingAt })
      onSaved()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: [day, time], what: `${intakeTitle(intake)}的見面時間`, save: () => save(day, time) })

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={`見面時間：${intakeTitle(intake)}`}>
      <div className="grid-2">
        <label className="field">
          <span>見面日期</span>
          <input className="input" type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="field">
          <span>時間（選填）</span>
          <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>
      <AwayWarning day={day} />
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary button--small" disabled={busy || !day}>
          記下見面時間
        </button>
        {intake.meetingOn && (
          <button type="button" className="button button--danger-text button--small" disabled={busy} onClick={() => void save('', '')}>
            沒約成
          </button>
        )}
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

export default MeetingForm
