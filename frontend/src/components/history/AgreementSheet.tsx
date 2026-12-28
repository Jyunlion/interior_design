import { useState } from 'react'
import { Link } from 'react-router'
import type { CaseEvent } from '../../api/caseHistory.ts'
import { documentPath, historyTerms, linesFirst, proofLabel, signatureSource } from '../../lib/caseHistory.ts'
import { formatDateTime, formatMoney } from '../../lib/format.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import MoreRows from '../MoreRows.tsx'
import SignatureImage from '../SignatureImage.tsx'
import Marked from './Marked.tsx'

const linesShown = 6

type Props = { event: CaseEvent; caseId: number; query: string; onClose: () => void }

function AgreementSheet({ event, caseId, query, onClose }: Props) {
  const [open, setOpen] = useState(false)
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  const signature = signatureSource(event)
  const path = documentPath(event, caseId)
  const { found, rest } = linesFirst(event, query)
  const lines = [...found, ...rest]
  const shortened = lines.length > linesShown + 1 ? Math.max(linesShown, found.length) : lines.length
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉內容" onClick={onClose} />
      <div className="sheet sheet--short agreement" role="dialog" aria-modal="true" aria-label={event.what}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{event.what}</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <p className="agreement__when">
          <strong>{event.who}</strong>
          <span>{formatDateTime(event.at)}</span>
        </p>
        {event.later && <p className="notice notice--warning">{event.later}</p>}
        {signature ? <SignatureImage src={signature} name={event.who} /> : event.kind !== 'refused' && <p className="agreement__unsigned">{event.unknown ?? proofLabel(event)}</p>}
        {event.amount !== undefined && <p className="agreement__amount">{formatMoney(event.amount)}</p>}
        {event.detail && <p>{event.detail}</p>}
        {lines.length > 0 && (
          <ul className="group agreement__lines" aria-label="當時的內容">
            {lines.slice(0, open ? lines.length : shortened).map(({ text, amount }, index) => (
              <li key={index}>
                <span>
                  <Marked text={text} terms={historyTerms(query)} />
                </span>
                {amount !== undefined && <span className="money">{formatMoney(amount)}</span>}
              </li>
            ))}
            <MoreRows hidden={lines.length - shortened} open={open} onToggle={() => setOpen(!open)} unit="項" />
          </ul>
        )}
        {path && (
          <Link className="button button--primary button--block" to={path}>
            看這份文件
          </Link>
        )}
      </div>
    </>
  )
}

export default AgreementSheet
