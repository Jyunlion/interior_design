import { type ReactNode, useRef } from 'react'
import type { Quote, QuoteBook, ShareInstallments, ShareView } from '../../api/types.ts'
import Money from '../Money.tsx'
import SignatureImage from '../SignatureImage.tsx'
import StatusBadge from '../StatusBadge.tsx'
import QuoteTerms from '../QuoteTerms.tsx'
import QuoteVersionDiff from '../QuoteVersionDiff.tsx'
import ClientStatusBadge from './ClientStatusBadge.tsx'
import { formatDate, formatDateTime, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { beforeSigning } from '../../lib/questionWords.ts'
import { totalLabel } from '../../lib/itemSections.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { bookPhotos } from '../../lib/quoteBook.ts'
import { totalDeltaText } from '../../lib/quoteDiff.ts'
import { formatValidUntil } from '../../lib/quoteValidity.ts'
import { revealHeading } from '../../lib/reveal.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import ClientRequestSection from './ClientRequestSection.tsx'
import { useShareConfirm } from '../../lib/sharedPage.ts'
import ConfirmForm from './ConfirmForm.tsx'
import NextStep from './NextStep.tsx'
import ExpiredAsk from './ExpiredAsk.tsx'
import InstallmentSchedule from './InstallmentSchedule.tsx'
import QuoteRevisionNotice from './QuoteRevisionNotice.tsx'
import PriorEstimateNote from './PriorEstimateNote.tsx'
import { itemTexts } from '../../lib/plainTerms.ts'
import PlainTerms from './PlainTerms.tsx'
import PrintSignatures from './PrintSignatures.tsx'
import QuoteCover, { type QuoteMasthead } from './QuoteCover.tsx'
import QuoteDivision from './QuoteDivision.tsx'
import QuoteItems from './QuoteItems.tsx'
import QuoteLeftOut from './QuoteLeftOut.tsx'
import QuoteNextSteps from './QuoteNextSteps.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/quote-book.css'
import { shareSignatureUrl, sharePhotoUrl } from '../../api/shareUrls.ts'

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

const noBook: QuoteBook = {}

type Revision = ShareView['quoteRevision']

type QuoteViewProps = UpdateProps & {
  quote: Quote
  book?: QuoteBook
  masthead?: QuoteMasthead
  children?: ReactNode
  signatureSrc?: string
  readOnly?: boolean
  installments?: ShareInstallments
  startOn?: string
  designFee?: ShareView['separateDesignFee']
  questions?: ShareView['questions']
  revision?: Revision
  priorEstimate?: ShareView['priorEstimate']
}

type OpeningProps = { quote: Quote; revision?: Revision; onSeeChanges: () => void; onSeeLeftOut: () => void; onSign?: () => void }

function QuoteOpening({ quote, revision, onSeeChanges, onSeeLeftOut, onSign }: OpeningProps) {
  const waiting = quote.status === 'sent'
  const { versionDiff, exclusions = [] } = quote
  const blocked = quote.expired || quote.designCreditOutdated || revision !== undefined
  return (
    <div className="quote-opening">
      <p className="row">
        <span>
          <strong>報價單</strong>　<span>第 {quote.version} 版・{quote.resentAt ? '更新日期' : '報價日期'} {formatDate(quote.resentAt ?? quote.sentAt ?? quote.createdAt)}</span>
        </span>
        {revision && !revision.latestVersion ? <StatusBadge status="superseded" label="修改中" /> : <ClientStatusBadge status={quote.status} />}
      </p>
      <p className="quote-opening__total">
        <span>{totalLabel(quote.total, false, (quote.tax ?? 0) !== 0)}</span>
        <strong>{unbrokenMoney(quote.total)}</strong>
      </p>
      {waiting && quote.validUntil && !quote.expired && <p>報價有效至 {formatValidUntil(quote.validUntil)}</p>}
      {revision && <QuoteRevisionNotice version={quote.version} revision={revision} />}
      {waiting && quote.resentAt && <p className="notice">設計師已在 {formatDate(quote.resentAt)} 更新這份報價，請以這裡的內容和金額為準。</p>}
      {waiting && quote.designCreditOutdated && (
        <p className="notice notice--warning">設計委託單已換新版，折抵金額和這份報價不同，請等設計師更新報價後再簽。</p>
      )}
      {versionDiff && waiting && (
        <button type="button" className={`quote-opening__changes${blocked ? ' quote-opening__changes--calm' : ''}`} onClick={onSeeChanges}>
          {wholeAmounts(totalDeltaText(versionDiff.totalDelta))}
          <span className="no-print">，看改了什麼</span>
        </button>
      )}
      {exclusions.length > 0 && (
        <button type="button" className="quote-opening__left-out" onClick={onSeeLeftOut}>
          <strong>不含</strong> {exclusions.join('、')}
        </button>
      )}
      {onSign && (
        <button type="button" className="button button--secondary button--block no-print" onClick={onSign}>
          看完了，去簽名
        </button>
      )}
    </div>
  )
}

function QuoteView({ token, quote, book = noBook, masthead, children, onUpdated, signatureSrc, readOnly = false, installments, startOn, designFee, questions, revision, priorEstimate }: QuoteViewProps) {
  const confirm = useShareConfirm(token)
  const credited = quote.designCreditApplied ?? false
  const viewing = usePhotoViewing()
  const photos = bookPhotos(book)
  const viewed = photos.findIndex(({ item }) => item.id === viewing.viewed)
  const samples = book.samples ?? []
  const changes = useRef<HTMLDivElement>(null)
  const leftOut = useRef<HTMLElement>(null)
  const signing = useRef<HTMLHeadingElement>(null)
  const expired = quote.status === 'sent' && quote.expired
  const signable = quote.status === 'sent' && !quote.expired && !quote.designCreditOutdated && !readOnly
  return (
    <section className="quote-book">
      {masthead && <QuoteCover token={token} masthead={masthead} photo={book.photo} onOpen={viewing.open} />}
      {children}
      <QuoteOpening quote={quote} revision={revision} onSeeChanges={() => revealHeading(changes.current)} onSeeLeftOut={() => revealHeading(leftOut.current)} onSign={signable && masthead ? () => revealHeading(signing.current) : undefined} />
      {expired && <ExpiredAsk token={token} name="報價" until={formatValidUntil(quote.validUntil)} questions={questions} onUpdated={onUpdated} />}
      {masthead && <QuoteDivision token={token} items={quote.items} samples={samples} />}
      <div className="quote-book__main stack">
        <QuoteItems token={token} items={quote.items} bySpace={quote.versionDiff && Boolean(quote.versionDiff.bySpace)} samples={samples} onOpenPhoto={viewing.open} total={quote.total} discount={quote.discount} designCredit={quote.designCredit} tax={quote.tax} />
        <QuoteLeftOut box={leftOut} exclusions={quote.exclusions} items={quote.items} />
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
      </div>
      <div className="quote-book__side stack">
        {quote.versionDiff && (
          <div ref={changes} tabIndex={-1} className="quote-book__changes">
            <QuoteVersionDiff diff={quote.versionDiff} open={quote.status === 'sent' && !readOnly} />
          </div>
        )}
        {quote.terms && <QuoteTerms terms={quote.terms} />}
        {installments && <InstallmentSchedule plan={installments} title={revision?.latestVersion ? `第 ${quote.version} 版的付款分期` : undefined} />}
        {questions && !expired && <ClientRequestSection token={token} requests={questions.items} changeOrders={[]} canRequest={questions.canAsk} question={beforeSigning} onUpdated={onUpdated} />}
        {expired && questions && questions.items.length > 0 && <NextStep />}
        {signable && (
          <section className="quote-sign stack" aria-labelledby="quote-sign-title">
            <h2 id="quote-sign-title" ref={signing} tabIndex={-1} className="no-print">確認簽名</h2>
            <p className="quote-sign__total">
              第 {quote.version} 版{totalLabel(quote.total, false, (quote.tax ?? 0) !== 0)} <Money amount={quote.total} />
            </p>
            <PrintSignatures />
            <ConfirmForm
              label="我確認這份報價"
              hint="確認後報價會鎖定，之後若有追加減會另開變更單請您同意。"
              requireSignature
              onConfirm={confirm}
              onUpdated={onUpdated}
            />
          </section>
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
      </div>
      {viewed >= 0 && <PhotoViewer photos={photos} start={viewed} photoSrc={(id) => sharePhotoUrl(token, id)} onClose={viewing.close} />}
    </section>
  )
}

export default QuoteView
