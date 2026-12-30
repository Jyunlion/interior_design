import type { ReactNode } from 'react'
import type { ConstructionContract, ConstructionContractInput, ContractFacts, ContractParty } from '../api/types.ts'
import type { BlankSlot } from '../lib/contractChecks.ts'
import { delayPenalty, installmentMoment, perMilleText, workDaysText } from '../lib/contracts.ts'
import { fullDate } from '../lib/dateText.ts'
import { formatDate } from '../lib/format.ts'
import Money from './Money.tsx'
import '../styles/contract.css'

const notAgreed = '未約定'

export type ContractDraftSlots = {
  blank: (slot: BlankSlot) => ReactNode
  reviewDays: ReactNode
  penalty: ReactNode
  payDays: ReactNode
  clientAddress: ReactNode
  clauses: ReactNode
}

type Terms = Pick<ConstructionContractInput, 'delayBasisPoints' | 'delayCapPercent'>

function ContractKeyFacts({ facts, terms, draft }: { facts: ContractFacts; terms: Terms; draft?: ContractDraftSlots }) {
  const penalty = delayPenalty(terms, facts.total)
  const workDays = workDaysText(facts)
  return (
    <section className="card stack" aria-labelledby="contract-key-title">
      <h2 id="contract-key-title">合約重點</h2>
      <dl className="contract-facts">
        <div className="contract-facts__total">
          <dt>合約總價{facts.taxRate > 0 && '（含稅）'}</dt>
          <dd>
            <Money amount={facts.total} />
            {facts.signedChanges !== 0 && (
              <small>
                報價 <Money amount={facts.quoteTotal} />
                {facts.signedChanges > 0 ? '，加上已簽變更單 ' : '，減去已簽變更單 '}
                <Money amount={Math.abs(facts.signedChanges)} />
              </small>
            )}
          </dd>
        </div>
        <div>
          <dt>預計開工</dt>
          <dd>{facts.startOn ? fullDate(facts.startOn) : (draft?.blank('startOn') ?? notAgreed)}</dd>
        </div>
        <div>
          <dt>預計完工</dt>
          <dd>{facts.finishOn ? fullDate(facts.finishOn) : (draft?.blank('finishOn') ?? notAgreed)}</dd>
        </div>
        {workDays && (
          <div>
            <dt>施工日</dt>
            <dd>{workDays}</dd>
          </div>
        )}
        <div>
          <dt>逾期違約金</dt>
          <dd>
            {draft?.penalty ??
              (penalty ? (
                <>
                  每晚一天 <Money amount={penalty.perDay} />
                  <small>
                    總價的{perMilleText(terms.delayBasisPoints)}，最多 <Money amount={penalty.cap} />
                  </small>
                </>
              ) : (
                notAgreed
              ))}
          </dd>
        </div>
        {draft && (
          <div>
            <dt>業主審閱期</dt>
            <dd>{draft.reviewDays}</dd>
          </div>
        )}
        <div>
          <dt>保固</dt>
          <dd>{facts.warrantyMonths > 0 ? `驗收後 ${facts.warrantyMonths} 個月` : (draft?.blank('warranty') ?? notAgreed)}</dd>
        </div>
      </dl>
      <p className="muted">之後簽的變更單，金額和天數另外加減。</p>
    </section>
  )
}

type PartyProps = { role: string; party: ContractParty; address?: string; nameBlank?: ReactNode; children?: ReactNode }

function Party({ role, party, address, nameBlank, children }: PartyProps) {
  const lines = [party.taxId && `統一編號 ${party.taxId}`, party.phone && `電話 ${party.phone}`, address && `地址 ${address}`].filter(Boolean)
  return (
    <li className="group__item contract-party">
      <span className="muted">{role}</span>
      <div className="contract-party">
        <strong>{party.name || nameBlank || notAgreed}</strong>
        {lines.map((line) => (
          <span key={line as string}>{line}</span>
        ))}
        {children}
      </div>
    </li>
  )
}

type Props = { contract: ConstructionContract; quoteLink?: (label: ReactNode) => ReactNode; draft?: ContractDraftSlots }

function ContractSheet({ contract, quoteLink, draft }: Props) {
  const { facts, clauses, payDays } = contract
  return (
    <>
      <ContractKeyFacts facts={facts} terms={contract} draft={draft} />
      <section className="stack" aria-labelledby="contract-payments-title">
        <h2 id="contract-payments-title">付款方式</h2>
        <ol className="group">
          {facts.installments.map((installment, index) => {
            const moment = installmentMoment(installment)
            return (
              <li key={`${installment.name}-${index}`} className="group__link">
                <span className="group__main">
                  <span className="group__title">{installment.name}</span>
                  {moment && <span className="muted">{moment}</span>}
                </span>
                <span className="group__aside">
                  <Money amount={installment.amount} />
                </span>
              </li>
            )
          })}
        </ol>
        {draft?.blank('payments')}
        {draft ? draft.payDays : <p className="muted">設計師請款後 {payDays} 天內付款。</p>}
      </section>
      <section className="stack" aria-labelledby="contract-parties-title">
        <h2 id="contract-parties-title">立約雙方</h2>
        <ul className="group">
          <Party role="業主" party={facts.client} address={draft ? undefined : contract.clientAddress} nameBlank={draft?.blank('clientName')}>
            {draft?.blank('clientPhone')}
            {draft?.clientAddress}
          </Party>
          <Party role="設計師" party={facts.studio} address={facts.studio.address} nameBlank={draft?.blank('studioName')}>
            {draft?.blank('studioTaxId')}
            {draft?.blank('studioPhone')}
            {draft?.blank('studioAddress')}
          </Party>
          {(facts.siteAddress || draft) && (
            <li className="group__item">
              <span className="muted">施工地址</span>
              <span className="contract-party">{facts.siteAddress || draft?.blank('siteAddress')}</span>
            </li>
          )}
        </ul>
      </section>
      <section className="stack" aria-labelledby="contract-attachments-title">
        <h2 id="contract-attachments-title">附件</h2>
        <ul className="group">
          {facts.attachments.map((attachment, index) => {
            const row = (
              <span className="group__main">
                <span className="group__title">
                  {attachment.title}
                  {attachment.version ? ` 第 ${attachment.version} 版` : ''}
                  {attachment.count ? ` ${attachment.count} 項` : ''}
                </span>
                {attachment.at && <span className="muted">{formatDate(attachment.at)} 確認</span>}
              </span>
            )
            const linked = attachment.kind === 'quote' && quoteLink
            return <li key={`${attachment.kind}-${index}`}>{linked ? linked(row) : <div className="group__link">{row}</div>}</li>
          })}
        </ul>
      </section>
      <section className="stack" aria-labelledby="contract-clauses-title">
        <h2 id="contract-clauses-title">條款</h2>
        {draft
          ? draft.clauses
          : clauses.map((clause, index) => (
              <details key={index} className="card contract-clause" open>
                <summary>
                  第 {index + 1} 條 {clause.title}
                </summary>
                <p className="contract-clause__body">{clause.body}</p>
              </details>
            ))}
      </section>
    </>
  )
}

export default ContractSheet
