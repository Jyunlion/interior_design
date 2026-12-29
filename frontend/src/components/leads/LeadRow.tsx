import { Link } from 'react-router'
import type { Lead } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { type Prospect, prospectDetails, prospectPath, prospectStage, prospectWish } from '../../lib/prospects.ts'
import { StepTapeGlance } from './StepTape.tsx'
import { useProspectActions } from './useProspectActions.tsx'

type Props = { prospect: Prospect & { lead: Lead }; beside: boolean; opened: boolean; leads: boolean; onChanged: () => void }

function LeadRow({ prospect, beside, opened, leads, onChanged }: Props) {
  const { main, menu, form, message } = useProspectActions({ prospect, compact: true, leads, onChanged })
  const { text, wait, late } = prospectStage(prospect, todayInTaipei())
  const wish = prospectWish(prospect)
  const details = prospectDetails(prospect)
  return (
    <li className={`prospect prospect--${prospect.lead.waitingFor}${opened ? ' prospect--opened' : ''}${leads ? ' prospect--leads' : ''}`}>
      <div className="prospect__head">
        <Link className="prospect__name" to={prospectPath(prospect)} replace={beside} aria-current={opened || undefined}>
          {prospect.name}
        </Link>
        <span className={late ? 'prospect__wait text-warning' : 'prospect__wait'}>{wait}</span>
      </div>
      {wish && <p className="prospect__wish">{wish}</p>}
      {details.length > 0 && <p className="prospect__more">{details.join('・')}</p>}
      {leads && <StepTapeGlance lead={prospect.lead} mini={false} />}
      {form ? (
        <div className="prospect__form">{form}</div>
      ) : (
        <div className="prospect__foot">
          <div className="prospect__stage">
            {!leads && <StepTapeGlance lead={prospect.lead} mini />}
            <strong>{text}</strong>
          </div>
          {!opened && (
            <>
              {main}
              {menu}
            </>
          )}
        </div>
      )}
      {message}
    </li>
  )
}

export default LeadRow
