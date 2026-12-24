import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewClaim, CrewContactDetail, CrewContactInput } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import CrewClaimActions from '../components/case/CrewClaimActions.tsx'
import CrewClaimsBatchRecord from '../components/CrewClaimsBatchRecord.tsx'
import CopyLineId from '../components/CopyLineId.tsx'
import CrewAliasSuggestions from '../components/CrewAliasSuggestions.tsx'
import CrewContactForm from '../components/CrewContactForm.tsx'
import CrewInsuranceCard from '../components/CrewInsuranceCard.tsx'
import CrewScheduleLink from '../components/CrewScheduleLink.tsx'
import CrewStatementLink from '../components/CrewStatementLink.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RecentPayouts from '../components/RecentPayouts.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import { telHref } from '../lib/contactLinks.ts'
import { contactLastPayLine } from '../lib/crewPay.ts'
import { claimStatusBadge, claimStatusLabel, pendingClaimCount } from '../lib/crewClaims.ts'
import { assignmentState, contactNames, pastDayRange } from '../lib/crews.ts'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { schedulePath } from '../lib/schedule.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'

const stateLabels = {
  done: { text: '已完工', badge: 'badge--confirmed' },
  scheduled: { text: '排程中', badge: 'badge--sent' },
  unreported: { text: '未回報完工', badge: 'badge--warning' },
}

function CrewContactPage() {
  const { crewId } = useParams()
  const id = Number(crewId)
  const navigate = useNavigate()
  const [detail, setDetail] = useState<CrewContactDetail | null>(null)
  const [resolved, setResolved] = useState<ReadonlyMap<number, CrewClaim['status']>>(new Map())
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [error, setError] = useState('')
  const [claimsError, setClaimsError] = useState('')
  const today = todayInTaipei()

  const { load, changed } = useFreshLoad(
    id,
    () => api.getCrewContact(id),
    (loaded) => {
      setDetail(loaded)
      setResolved(new Map())
    },
    (failure) => setError(errorMessage(failure)),
  )

  async function save(input: CrewContactInput): Promise<boolean> {
    try {
      await api.updateCrewContact(id, input)
      setEditing(false)
      setError('')
      load()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function remove() {
    try {
      await api.deleteCrewContact(id)
      leaveQuietly(() => navigate('/crews'))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const contact = detail?.contact
  const claims = (detail?.claims ?? []).map((claim) => ({ ...claim, status: resolved.get(claim.id) ?? claim.status }))
  const waiting = pendingClaimCount(claims)
  const conflicted = (message: string) => {
    load()
    setClaimsError(message)
  }
  const markResolved = (claim: CrewClaim) => {
    setResolved((current) => new Map(current).set(claim.id, claim.status))
    changed()
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title={contact?.name ?? '師傅'} backTo="/crews" />
      <ErrorText message={error} />
      {contact && editing && <CrewContactForm initial={contact} submitLabel="儲存" onSubmit={save} onCancel={() => setEditing(false)} />}
      {contact && detail && !editing && (
        <section className="card stack" aria-label="聯絡資料">
          {contact.trades.length > 0 && (
            <p className="chip-row">
              {contact.trades.map((trade) => (
                <span key={trade} className="badge">
                  {trade}
                </span>
              ))}
            </p>
          )}
          {detail.lastPays.length > 0 && (
            <ul className="crew-last-pays" aria-label="上次議定工錢">
              {detail.lastPays.map((last) => (
                <li key={last.trade}>
                  <span className="badge">{last.trade}</span> {contactLastPayLine(last)}
                </li>
              ))}
            </ul>
          )}
          {contact.aliases.length > 0 && <p className="muted">別名：{contact.aliases.join('、')}</p>}
          <p>{contact.phone || <span className="muted">沒有電話</span>}</p>
          {contact.lineId && <p className="muted">LINE ID：{contact.lineId}</p>}
          {contact.note && <p className="pre-wrap">{contact.note}</p>}
          <div className="button-row">
            {contact.phone && (
              <a className="button button--primary button--small" href={telHref(contact.phone)}>
                撥打
              </a>
            )}
            {contact.lineId && <CopyLineId lineId={contact.lineId} name={contact.name} />}
            <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
              編輯
            </button>
            {!confirmingDelete && (
              <button type="button" className="button button--danger-text button--small" onClick={() => setConfirmingDelete(true)}>
                刪除
              </button>
            )}
          </div>
          {confirmingDelete && (
            <div className="notice notice--warning stack">
              <p>從通訊錄刪除{contact.name}？過去的排程和支出不會受影響。</p>
              <div className="button-row">
                <button type="button" className="button button--secondary button--small" onClick={() => setConfirmingDelete(false)}>
                  取消
                </button>
                <button type="button" className="button button--danger button--small" onClick={remove}>
                  確定刪除
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {contact && !editing && <CrewInsuranceCard contact={contact} onSaved={load} />}
      {detail && (
        <section className="stack" aria-label="合作過的案件">
          <h2 className="section-title">
            合作過的排程 <span className="muted">{detail.assignments.length} 筆</span>
          </h2>
          {detail.assignments.length === 0 && <p className="empty">還沒有排過工。排程時用名字或電話對到這位師傅。</p>}
          {detail.assignments.length > 0 && (
            <ul className="group">
              {detail.assignments.map((assignment) => {
                const state = stateLabels[assignmentState(assignment, today)]
                return (
                  <li key={assignment.id}>
                    <Link className="group__link" to={schedulePath(assignment.caseId, assignment.id)}>
                      <span className="group__main">
                        <span className="group__title">{assignment.caseName}</span>
                        <span className="muted">
                          {assignment.trade}・{pastDayRange(assignment.startsOn, assignment.endsOn, today)}
                        </span>
                      </span>
                      <span className={`badge ${state.badge}`}>{state.text}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
      {detail && detail.payments.length > 0 && (
        <section className="stack" aria-label="付給師傅的款項">
          <h2 className="section-title">付款紀錄</h2>
          <p className="hint">只算付款對象是「{contactNames(detail.contact).join('」或「')}」的支出。</p>
          <ul className="group">
            <li className="group__item">
              <div className="row">
                <span className="group__title">已付合計</span>
                <Money amount={detail.paidTotal} />
              </div>
              {detail.unpaidTotal > 0 && (
                <div className="row">
                  <span className="text-danger">未付</span>
                  <Money amount={detail.unpaidTotal} className="text-danger" />
                </div>
              )}
            </li>
            {detail.payments.map((payment) => (
              <li key={payment.caseId}>
                <Link className="group__link" to={`/cases/${payment.caseId}?tab=expenses`}>
                  <span className="group__main">
                    <span className="group__title">{payment.caseName}</span>
                    {payment.unpaid > 0 && (
                      <span className="text-danger">
                        未付 <Money amount={payment.unpaid} />
                      </span>
                    )}
                  </span>
                  <Money amount={payment.paid} />
                </Link>
              </li>
            ))}
          </ul>
          {detail.recentPaid.length > 0 && (
            <>
              <h3 className="section-title">
                最近付款 <span className="muted">30 天內，可傳付款通知</span>
              </h3>
              <RecentPayouts paid={detail.recentPaid} showPayee={false} />
            </>
          )}
        </section>
      )}
      {detail && detail.claims.length > 0 && (
        <section className="stack" aria-label="師傅請款">
          <h2 className="section-title">
            師傅請款{' '}
            <span className="muted">
              {claims.length} 筆{waiting > 0 && `・${waiting} 筆待核對`}
            </span>
          </h2>
          <CrewClaimsBatchRecord
            contactId={id}
            name={detail.contact.name}
            claims={claims}
            statementToken={detail.statementToken}
            onChanged={load}
          />
          <ErrorText reveal message={claimsError} />
          <ul className="group">
            {claims.map((claim) => (
              <li key={claim.id}>
                <Link className="group__link" to={`/cases/${claim.caseId}`}>
                  <span className="group__main">
                    <span className="group__title">{claim.caseName}</span>
                    <span className="muted">
                      {[claim.trade, formatDate(claim.createdAt), claim.description].filter(Boolean).join('・')}
                    </span>
                    {claim.status === 'returned' && claim.returnReason && <span className="muted">退回原因：{claim.returnReason}</span>}
                    {claim.resubmitted && claim.status === 'returned' && <span className="muted">師傅已修改後重送</span>}
                  </span>
                  <span className="group__aside">
                    <Money amount={claim.amount} />
                    <StatusBadge status={claimStatusBadge(claim.status)} label={claimStatusLabel(claim.status)} />
                  </span>
                </Link>
                {(claim.status === 'pending' || resolved.has(claim.id)) && (
                  <div className="crew-contact-claim__actions">
                    <CrewClaimActions claim={claim} onResolved={markResolved} onChanged={load} onConflict={conflicted} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {detail && <CrewAliasSuggestions contactId={id} name={detail.contact.name} suggestions={detail.payeeSuggestions} onChanged={load} />}
      {detail && <CrewScheduleLink contactId={id} name={detail.contact.name} token={detail.scheduleToken} lastOpenedAt={detail.scheduleLastOpenedAt} onChanged={load} />}
      {detail && <CrewStatementLink contactId={id} name={detail.contact.name} token={detail.statementToken} detail={detail} onChanged={load} />}
      <AppNav />
    </main>
  )
}

export default CrewContactPage
