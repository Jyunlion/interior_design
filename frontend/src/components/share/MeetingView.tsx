import type { MeetingNote } from '../../api/types.ts'
import { formatDateTime } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import ClientStatusBadge from './ClientStatusBadge.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import TellDesigner from './TellDesigner.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

function MeetingView({ token, meeting, onUpdated }: UpdateProps & { meeting: MeetingNote }) {
  return (
    <section className="stack">
      <h2>{meeting.title}</h2>
      <p className="row">
        <span className="muted">
          {formatPlanDay(meeting.heldOn)}
          {meeting.attendees && `・${meeting.attendees}`}
        </span>
        <ClientStatusBadge status={meeting.status} />
      </p>
      <div className="card">
        <p className="pre-wrap">{meeting.body}</p>
      </div>
      {meeting.status === 'sent' && (
          <>
          <ConfirmForm
            label="我確認以上內容"
            hint="確認後這份紀錄就不能再修改。"
            onConfirm={(name) => shareApi.confirmShare(token, name)}
            onUpdated={onUpdated}
          />
          <TellDesigner about={`會議紀錄「${meeting.title}」`} />
        </>
      )}
      {meeting.status === 'confirmed' && (
        <>
          <p className="notice">
            {meeting.confirmedBy} 已於 {formatDateTime(meeting.confirmedAt)} 確認
          </p>
          <NextStep />
        </>
      )}
    </section>
  )
}

export default MeetingView
