import { Link } from 'react-router'
import type { CrewContactDetail } from '../../api/types.ts'
import { contactLastPayLine } from '../../lib/crewPay.ts'
import { contactNames } from '../../lib/crews.ts'
import Money from '../Money.tsx'
import RecentPayouts from '../RecentPayouts.tsx'
import CrewFold from './CrewFold.tsx'

function CrewMoney({ detail }: { detail: CrewContactDetail }) {
  const { payments, paidTotal, unpaidTotal, lastPays, recentPaid, contact } = detail
  if (payments.length === 0 && lastPays.length === 0) {
    return null
  }
  return (
    <section className="crew-part" aria-label="付給師傅的款項">
      <h3 className="section-title">工錢</h3>
      <div className="group">
        {payments.length > 0 && (
          <div className="crew-money">
            <p>
              <span>還沒付</span>
              <Money amount={unpaidTotal} className={unpaidTotal > 0 ? 'crew-money__due' : 'muted'} />
            </p>
            <p>
              <span>已付</span>
              <Money amount={paidTotal} />
            </p>
          </div>
        )}
        {lastPays.length > 0 && (
          <ul className="crew-last-pays" aria-label="上次議定工錢">
            {lastPays.map((last) => (
              <li key={last.trade}>
                <strong>{last.trade}</strong> {contactLastPayLine(last)}
              </li>
            ))}
          </ul>
        )}
        {payments.length > 0 && (
          <CrewFold label="各案付款" title="各案付款" status={`${payments.length} 案`}>
            <p className="hint">只算付款對象是「{contactNames(contact).join('」或「')}」的支出。</p>
            <ul className="crew-rows">
              {payments.map((payment) => (
                <li key={payment.caseId}>
                  <Link className="group__link" to={`/cases/${payment.caseId}?tab=expenses`}>
                    <span className="group__main">
                      <span className="group__title">{payment.caseName}</span>
                      {payment.unpaid > 0 && (
                        <span className="muted">
                          還沒付 <Money amount={payment.unpaid} />
                        </span>
                      )}
                    </span>
                    <Money amount={payment.paid} />
                  </Link>
                </li>
              ))}
            </ul>
          </CrewFold>
        )}
        {recentPaid.length > 0 && (
          <CrewFold label="最近付款" title="最近付款" status="可傳付款通知">
            <RecentPayouts paid={recentPaid} from={`/crews/${contact.id}`} showPayee={false} />
          </CrewFold>
        )}
      </div>
    </section>
  )
}

export default CrewMoney
