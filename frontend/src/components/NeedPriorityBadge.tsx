import type { NeedPriority } from '../api/types.ts'
import { priorityLabel } from '../lib/needs.ts'
import '../styles/needs.css'

function NeedPriorityBadge({ priority }: { priority: NeedPriority }) {
  return <span className={`need-badge need-badge--${priority}`}>{priorityLabel(priority)}</span>
}

export default NeedPriorityBadge
