import { shareSignatureUrl } from '../../api/client.ts'
import type { Quote, ShareInstallments, ShareView } from '../../api/types.ts'
import ItemsTable from '../ItemsTable.tsx'
import Money from '../Money.tsx'
import SignatureImage from '../SignatureImage.tsx'
import StatusBadge from '../StatusBadge.tsx'
import QuoteTerms from '../QuoteTerms.tsx'
import QuoteVersionDiff from '../QuoteVersionDiff.tsx'
import ClientStatusBadge from './ClientStatusBadge.tsx'
import { formatDate, formatDateTime } from '../../lib/format.ts'
import { formatValidUntil } from '../../lib/quoteValidity.ts'
import ClientRequestSection from './ClientRequestSection.tsx'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import InstallmentSchedule from './InstallmentSchedule.tsx'
import QuoteRevisionNotice from './QuoteRevisionNotice.tsx'
import PriorEstimateNote from './PriorEstimateNote.tsx'
import { itemTexts } from '../../lib/plainTerms.ts'
import PlainTerms from './PlainTerms.tsx'
import QuoteNextSteps from './QuoteNextSteps.tsx'
import type { UpdateProps } from './updateProps.ts'

type QuoteViewProps = UpdateProps & {
  quote: Quote
  signatureSrc?: string
  readOnly?: boolean
  installments?: ShareInstallments
  startOn?: string
  designFee?: ShareView['separateDesignFee']
  questions?: ShareView['questions']
  revision?: ShareView['quoteRevision']
  priorEstimate?: ShareView['priorEstimate']
}

function QuoteView({ token, quote, onUpdated, signatureSrc, readOnly = false, installments, startOn, designFee, questions, revision, priorEstimate }: QuoteViewProps) {
  const confirm = useShareConfirm(token)
  const credited = quote.designCreditApplied ?? false
  return (
    <section className="stack">
      <p className="row">
        <span>
          第 {quote.version} 版・{quote.resentAt ? '更新日期' : '報價日期'} {formatDate(quote.resentAt ?? quote.sentAt ?? quote.createdAt)}
        </span>
        {revision && !revision.latestVersion ? <StatusBadge status="superseded" label="修改中" /> : <ClientStatusBadge status={quote.status} />}
      </p>
      {revision && <QuoteRevisionNotice version={quote.version} revision={revision} />}
      {quote.status === 'sent' && quote.resentAt && <p className="notice">設計師已在 {formatDate(quote.resentAt)} 更新這份報價，請以這裡的內容和金額為準。</p>}
      {quote.status === 'sent' && quote.validUntil && (
        <p className={quote.expired ? 'notice notice--warning' : 'muted'}>
          報價有效至 {formatValidUntil(quote.validUntil)}
          {quote.expired && '，報價已過期，請聯絡設計師更新'}
        </p>
      )}
      {quote.status === 'sent' && quote.designCreditOutdated && (
        <p className="notice notice--warning">設計委託單已換新版，折抵金額和這份報價不同，請等設計師更新報價後再簽。</p>
      )}
      {quote.versionDiff && <QuoteVersionDiff diff={quote.versionDiff} open={quote.status === 'sent' && !readOnly} />}
      <ItemsTable items={quote.items} total={quote.total} discount={quote.discount} designCredit={quote.designCredit} tax={quote.tax} />
      <PlainTerms texts={quote.items.flatMap(itemTexts)} />
      {priorEstimate && <PriorEstimateNote estimate={priorEstimate} quoteTaxRate={quote.taxRate ?? 0} />}
      {designFee && (
        <p className="notice">
          設計費已另外簽設計委託單（<Money amount={designFee.total} />），不包含在這份報價裡。
          {credited && (designFee.unpaid ?? 0) > 0 && (
            <>
              還沒付的設計費 <Money amount={designFee.unpaid ?? 0} /> 仍照委託單各期付款。
            </>
          )}
        </p>
      )}
      {designFee && !credited && quote.status === 'sent' && (designFee.credit ?? 0) > 0 && (
        <p className="notice notice--warning">
          委託單約定可折抵設計費 <Money amount={designFee.credit ?? 0} />，這份報價還沒折抵，簽名前請先和設計師確認。
        </p>
      )}
      {quote.terms && <QuoteTerms terms={quote.terms} />}
      {installments && <InstallmentSchedule plan={installments} title={revision?.latestVersion ? `第 ${quote.version} 版的付款分期` : undefined} />}
      {questions && <ClientRequestSection token={token} requests={questions.items} changeOrders={[]} canRequest={questions.canAsk} beforeSigning onUpdated={onUpdated} />}
      {quote.status === 'sent' && quote.expired && questions && questions.items.length > 0 && <NextStep />}
      {quote.status === 'sent' && !quote.expired && !quote.designCreditOutdated && !readOnly && (
        <ConfirmForm
          label="我確認這份報價"
          hint="確認後報價會鎖定，之後若有追加減會另開變更單請您同意。"
          requireSignature
          onConfirm={confirm}
          onUpdated={onUpdated}
        />
      )}
      {quote.status === 'confirmed' && (
        <>
          <p className="notice">
            {quote.confirmedBy} 已於 {formatDateTime(quote.confirmedAt)} 確認
          </p>
          {quote.signed && <SignatureImage src={signatureSrc ?? shareSignatureUrl(token)} name={quote.confirmedBy} />}
          {!readOnly && <NextStep />}
          {!readOnly && <QuoteNextSteps startOn={startOn} installments={installments} />}
        </>
      )}
    </section>
  )
}

export default QuoteView
