import { Link } from 'react-router'
import { firstMeetingPath } from '../lib/agendaPath.ts'

function FirstMeetingQuestionsLink({ caseId, from }: { caseId: number; from: 'needs' | 'agenda' }) {
  return (
    <Link className="group__link measure-link" to={`${firstMeetingPath(caseId)}?from=${from}`}>
      <span className="group__main">
        <span className="group__title">第一次見面要問的</span>
        <span className="muted">照著問，問完一起整理成需求和案件資料</span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default FirstMeetingQuestionsLink
