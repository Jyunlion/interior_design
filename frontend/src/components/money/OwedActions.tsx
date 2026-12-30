import { Link } from 'react-router'
import type { Receivable, Studio } from '../../api/types.ts'
import { isLate, receivableReminder } from '../../lib/moneyDue.ts'
import type { Loaded } from '../../lib/useLoaded.ts'
import LineShareLink from '../LineShareLink.tsx'
import { installmentPath } from '../../lib/casePlaces.ts'

export type OwedActionsProps = {
  receivable: Receivable
  dueTogether: number
  sendsFirst: boolean
  short?: boolean
  studio: Loaded<Studio>
  onReminded: (id: number) => void
  onPay: () => void
}

function OwedActions({ receivable, dueTogether, sendsFirst, short = false, studio, onReminded, onPay }: OwedActionsProps) {
  const { milestoneId, caseId, caseName, name, remindCount = 0 } = receivable
  const what = `${caseName} ${name}`
  if (receivable.transferReported) {
    return (
      <Link className="button button--secondary button--small" aria-label={`核對匯款：${what}`} to={installmentPath(caseId, milestoneId)}>
        核對匯款
      </Link>
    )
  }
  const send = isLate(receivable) ? (remindCount > 0 ? '再傳催款訊息' : '傳催款訊息') : '提醒付款'
  return (
    <>
      <LineShareLink
        className={`button ${sendsFirst ? 'button--line' : 'button--secondary'} button--small`}
        label={`${send}：${what}`}
        message={receivableReminder(receivable, studio.value, dueTogether)}
        needs={[studio]}
        onShared={() => onReminded(milestoneId)}
      >
        {short ? (isLate(receivable) ? '催款' : '提醒') : send}
      </LineShareLink>
      <button type="button" className="button button--secondary button--small" aria-label={`記收款：${what}`} onClick={onPay}>
        記收款
      </button>
    </>
  )
}

export default OwedActions
