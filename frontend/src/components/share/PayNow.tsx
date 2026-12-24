import type { ReactNode } from 'react'
import type { ShareMoney, ShareMoneyLine } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { dueNow, moneyCardId } from '../../lib/dueNow.ts'
import { deadlineText } from '../../lib/moneyLineState.ts'
import Money from '../Money.tsx'
import DocumentLink from './DocumentLink.tsx'
import FoldLink from './FoldLink.tsx'

function PayLink({ only, children }: { only?: ShareMoneyLine; children: ReactNode }) {
  return only?.token ? (
    <DocumentLink className="pay-now" token={only.token}>
      {children}
    </DocumentLink>
  ) : (
    <FoldLink className="pay-now" to={moneyCardId}>
      {children}
    </FoldLink>
  )
}

function withoutLaterDate(line: ShareMoneyLine): ShareMoneyLine {
  const movedCloser = (line.dueChangedFrom ?? '') > (line.dueOn ?? '')
  return movedCloser ? line : { ...line, dueChangedFrom: undefined }
}

function PayNow({ money, shownTokens }: { money: ShareMoney; shownTokens: ReadonlySet<string> }) {
  const { due, total, firstDue } = dueNow(money)
  const only = due.length === 1 ? due[0] : undefined
  if (due.length === 0 || (only?.token && shownTokens.has(only.token))) {
    return null
  }
  return (
    <PayLink only={only}>
      <span>這次要付</span>
      <strong>
        <Money amount={total} />
      </strong>
      <span className="pay-now__when">
        {only ? only.dueOn && deadlineText(withoutLaterDate(only)) : `共 ${due.length} 筆${firstDue ? `，最早 ${monthDay(firstDue)}` : ''}`}
      </span>
      <span className="chevron" aria-hidden="true">
        ›
      </span>
    </PayLink>
  )
}

export default PayNow
