import type { ClientDoneTask } from '../../api/types.ts'
import PhotoLinks from '../PhotoLinks.tsx'
import { monthDay } from '../../lib/dateText.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'

function DoneTaskItem({ token, task }: { token: string; task: ClientDoneTask }) {
  return (
    <div className="group__item client-task stack">
      <span className="group__main">
        <span className="group__title">{task.title}</span>
        <span className="client-task__done">已完成 {monthDay(task.doneOn)}</span>
      </span>
      {task.acked && <p className="client-task__ack">{task.ackNote ? `設計師已收到：${task.ackNote}` : '設計師已收到'}</p>}
      <PhotoLinks ids={task.photoIds} srcFor={(id) => sharePhotoUrl(token, id)} alt={(index) => `${task.title} 的照片 ${index + 1}`} className="todo__photos" />
    </div>
  )
}

export default DoneTaskItem
