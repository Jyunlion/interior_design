import { Link } from 'react-router'
import type { Case } from '../../api/types.ts'
import CaseCover from '../CaseCover.tsx'
import PlanTile from '../PlanTile.tsx'
import { CallLink, MapLink } from './CaseContact.tsx'
import ReportButton from '../report/ReportButton.tsx'
import '../../styles/case-bar.css'

type Props = { caseData: Case; backTo: string; urgent: number; onOpen: () => void }

function CaseBar({ caseData, backTo, urgent, onOpen }: Props) {
  const { name, clientPhone, address, coverPhotoId, archivedAt } = caseData
  const text = urgent > 0 ? `${urgent} 件先處理` : archivedAt ? '已封存' : '案件概況'
  return (
    <header className="page-header case-bar">
      <Link className="page-header__back" to={backTo} aria-label="返回">
        ‹
      </Link>
      <div className="case-bar__case">
        <CaseCover photoId={coverPhotoId} size={36}>
          <PlanTile of={caseData} />
        </CaseCover>
        <h1>{name}</h1>
        <button type="button" className={`case-bar__open${urgent > 0 ? ' case-bar__open--urgent' : ''}`} aria-label={urgent > 0 || archivedAt ? `${text}，打開案件概況` : `打開${text}`} onClick={onOpen}>
          {text}
          <span aria-hidden="true"> ▾</span>
        </button>
      </div>
      <div className="page-header__actions">
        <CallLink phone={clientPhone} asIcon />
        <MapLink address={address} asIcon />
      </div>
      <ReportButton title={name} />
    </header>
  )
}

export default CaseBar
