import type { Case, MeetingNote } from '../../api/types.ts'
import { waitedTooLong } from '../../lib/clientReminders.ts'
import { meetingTodo, reminderList } from '../../lib/combinedReminder.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useCombinedReminder } from '../useCombinedReminder.tsx'

type Props = { caseData: Case; notes: MeetingNote[]; onReminded: () => void }

function MeetingsWaiting({ caseData, notes, onReminded }: Props) {
  const today = todayInTaipei()
  const waiting = notes.filter(({ status, shareToken }) => status === 'sent' && shareToken !== '').map((note) => meetingTodo(note, today))
  const { button, panel } = useCombinedReminder({ caseData, list: reminderList(waiting, today), unit: '份', label: 'LINE 提醒業主', onReminded, className: 'button--small' })
  const longest = Math.max(...waiting.map(({ waitingDays }) => waitingDays))
  const days = waiting.length > 1 ? `最久等了 ${longest} 天` : `等了 ${longest} 天`
  return (
    <>
      {waiting.length > 0 && (
        <section className="meetings-waiting" aria-label="會議紀錄確認提醒">
          <p>
            <strong>{waiting.length} 份等業主確認</strong>
            {waitedTooLong(longest) && <span className="muted">{days}</span>}
          </p>
          {button}
        </section>
      )}
      {panel}
    </>
  )
}

export default MeetingsWaiting
