import { Link } from 'react-router'
import { agendaPath } from '../lib/agendaPath.ts'
import '../styles/agenda-link.css'

function AgendaLink({ caseId, name }: { caseId: number; name: string }) {
  return (
    <Link className="agenda-link" to={agendaPath(caseId, 'home')} aria-label={`準備這次要談的：${name}`}>
      準備這次要談的 ›
    </Link>
  )
}

export default AgendaLink
