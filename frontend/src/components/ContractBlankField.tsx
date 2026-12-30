import { Link } from 'react-router'
import { caseFormPath, type CaseFormPart } from '../lib/casePlaces.ts'
import { blankId, type BlankSlot, type ContractBlank } from '../lib/contractChecks.ts'
import { studioLink } from '../lib/studioProfile.ts'

const caseParts: Partial<Record<BlankSlot, CaseFormPart>> = { startOn: 'dates', finishOn: 'dates', warranty: 'warranty' }

function fillPath({ slot, place }: ContractBlank, caseId: number): string {
  const here = window.location.pathname
  if (place === 'studio') {
    return studioLink(here, 'contract')
  }
  if (place === 'payments') {
    return `/cases/${caseId}?tab=payments`
  }
  const part = caseParts[slot]
  return part ? caseFormPath(caseId, part, here) : `/cases/${caseId}/edit?return=${encodeURIComponent(here)}`
}

type Props = { blank: ContractBlank; caseId: number; onFillHere: () => void }

function ContractBlankField({ blank, caseId, onFillHere }: Props) {
  const className = `contract-blank${blank.required ? ' contract-blank--required' : ''}`
  if (blank.place === 'clientAddress') {
    return (
      <button type="button" id={blankId(blank.slot)} className={className} onClick={onFillHere}>
        {blank.label}
      </button>
    )
  }
  return (
    <Link id={blankId(blank.slot)} className={className} to={fillPath(blank, caseId)}>
      {blank.label}
    </Link>
  )
}

export default ContractBlankField
