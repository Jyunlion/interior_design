import { Link } from 'react-router'
import type { FirstMeetingPhoto } from '../api/types.ts'
import { stylePhotosPath } from '../lib/agendaPath.ts'
import { reactionCountText } from '../lib/inspirationPicks.ts'

function StylePhotosLink({ caseId, seen }: { caseId: number; seen: FirstMeetingPhoto[] }) {
  return (
    <Link className="group__link measure-link" to={stylePhotosPath(caseId)}>
      <span className="group__main">
        <span className="group__title">一起看照片</span>
        <span className="muted">{reactionCountText(seen) || '點喜歡的，風格就記好'}</span>
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )
}

export default StylePhotosLink
