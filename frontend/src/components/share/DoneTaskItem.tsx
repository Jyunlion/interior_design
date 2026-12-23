import { sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ClientDoneTask } from '../../api/types.ts'
import { monthDay } from '../../lib/moneyLineState.ts'

function DoneTaskItem({ token, task }: { token: string; task: ClientDoneTask }) {
  return (
    <div className="group__item client-task stack">
      <span className="group__main">
        <span className="group__title">{task.title}</span>
        <span className="client-task__done">已完成 {monthDay(task.doneOn)}</span>
      </span>
      {task.acked && <p className="client-task__ack">{task.ackNote ? `設計師已收到：${task.ackNote}` : '設計師已收到'}</p>}
      {task.photoIds.length > 0 && (
        <div className="photo-grid todo__photos">
          {task.photoIds.map((id, index) => (
            <a key={id} href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${task.title} 的照片 ${index + 1}`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
    </div>
  )
}

export default DoneTaskItem
