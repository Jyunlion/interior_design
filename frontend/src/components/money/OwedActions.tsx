import { Link } from 'react-router'
import type { Receivable, Studio } from '../../api/types.ts'
import { caseReminder, isLate } from '../../lib/moneyDue.ts'
import type { Loaded } from '../../lib/useLoaded.ts'
import LineShareLink from '../LineShareLink.tsx'
import { installmentPath } from '../../lib/casePlaces.ts'

export type OwedActionsProps = {
  receivable: Receivable
  remindTogether: Receivable[]
  dueTogether: number
  today: string
  sendsFirst: boolean
  short?: boolean
  studio: Loaded<Studio>
  onReminded: (ids: number[]) => void
  onPay: () => void
}

function OwedActions({ receivable, remindTogether, dueTogether, today, sendsFirst, short = false, studio, onReminded, onPay }: OwedActionsProps) {
  const { milestoneId, caseId, caseName, name } = receivable
  const what = `${caseName} ${name}`
  if (receivable.transferReported) {
    return (
      <Link className="button button--secondary button--small" aria-label={`核對匯款：${what}`} to={installmentPath(caseId, milestoneId)}>
        核對匯款
      </Link>
    )
  }
  const several = remindTogether.length > 1 ? `${remindTogether.length} 期` : ''
  const late = isLate(receivable)
  const send = late ? (remindTogether.some(({ remindCount = 0 }) => remindCount > 0) ? '再傳催款訊息' : '傳催款訊息') : '提醒付款'
  return (
    <>
      {remindTogether.length > 0 && (
        <LineShareLink
          className={`button ${sendsFirst ? 'button--line' : 'button--secondary'} button--small`}
          label={`${send}：${several ? `${caseName} ${several}` : what}`}
          message={caseReminder(remindTogether, studio.value, dueTogether, today)}
          needs={[studio]}
          onShared={() => onReminded(remindTogether.map((item) => item.milestoneId))}
        >
          {`${short ? (late ? '催款' : '提醒') : send}${several && `（${several}）`}`}
        </LineShareLink>
      )}
      <button type="button" className="button button--secondary button--small" aria-label={`記收款：${what}`} onClick={onPay}>
        記收款
      </button>
    </>
  )
}

export default OwedActions
