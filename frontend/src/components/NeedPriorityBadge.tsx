import type { NeedLine } from '../api/types.ts'
import { needBadge } from '../lib/needs.ts'
import '../styles/needs.css'

function NeedPriorityBadge({ need }: { need: Pick<NeedLine, 'text' | 'priority'> }) {
  const { tone, label } = needBadge(need)
  return <span className={`need-badge need-badge--${tone}`}>{label}</span>
}

export default NeedPriorityBadge
