import { Suspense, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { contractsApi } from '../../api/contracts.ts'
import { api } from '../../api/client.ts'
import type { Case, ConstructionContract, Estimate, Quote } from '../../api/types.ts'
import { contractPath } from '../../lib/contractStatus.ts'
import { expiryNeedsReminder, daysWaitingSince, quoteReminderMessage, waitedTooLong } from '../../lib/clientReminders.ts'
import { remindedRecently } from '../../lib/clientTodoReminders.ts'
import { formatNearDateTime, todayInTaipei, wholeAmounts } from '../../lib/format.ts'
import { openedLabel, sendPhase } from '../../lib/linkOpens.ts'
import { extendedValidUntil } from '../../lib/quoteValidity.ts'
import { shareUrl } from '../../lib/share.ts'
import { useCaseNextStep } from '../../lib/useCaseNextStep.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ContractNow from './ContractNow.tsx'
import ContractRow from './ContractRow.tsx'
import DocumentQuestions from './DocumentQuestions.tsx'
import QuoteCard from './QuoteCard.tsx'
import { LaterItemsCard } from './lazyTabs.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import '../../styles/list-cards.css'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { estimatePath } from '../../lib/casePlaces.ts'
import { rangeText, estimateStatus } from '../../lib/estimateStatus.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

function estimateSummary({ version, total, taxRate }: Estimate): string {
  return `第 ${version} 版・${total.high > 0 ? `${rangeText(total)}${taxRate > 0 ? '（含稅）' : '（未稅）'}` : '還沒填金額'}`
}

const sampleRows: SketchRow[] = [
  { name: '浴室地壁磚拆除', detail: '拆除 1 式', end: 'NT$ 18,000' },
  { name: '浴室壁磚鋪貼', detail: '泥作 8 坪', end: 'NT$ 52,000' },
  { name: '主臥系統衣櫃', detail: '木作 12 尺', end: 'NT$ 78,000' },
  { name: '合計', end: 'NT$ 148,000' },
]

function QuotesTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [error, setError] = useState('')
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [extendedId, setExtendedId] = useState(0)
  const [extending, setExtending] = useState(false)
  const [contracts, setContracts] = useState<ConstructionContract[] | null>(null)
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    api
      .listQuotes(caseData.id)
      .then(setQuotes)
      .catch((failure) => setError(errorMessage(failure)))
    casePageApi
      .listEstimates(caseData.id)
      .then((listed) => setEstimate(listed.estimates?.[0] ?? null))
      .catch(() => setEstimate(null))
  }, [caseData.id])

  const today = todayInTaipei()
  const open = quotes?.find((quote) => quote.status !== 'confirmed' && quote.status !== 'superseded')
  const revisedVersion = open?.status === 'draft' && !open.sentAt ? open.version - 1 : 0
  const hasConfirmed = quotes?.some((quote) => quote.status === 'confirmed') ?? false
  const canRevise = quotes !== null && hasConfirmed && !open

  useEffect(() => {
    if (hasConfirmed) {
      contractsApi
        .list(caseData.id)
        .then((listed) => setContracts(Array.isArray(listed) ? listed : []))
        .catch((failure) => setError(errorMessage(failure)))
    }
  }, [caseData.id, hasConfirmed])

  async function update(change: Promise<Quote>): Promise<boolean> {
    try {
      const changed = await change
      setQuotes((current) => current?.map((quote) => (quote.id === changed.id ? changed : quote)) ?? null)
      setError('')
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function extend(quote: Quote) {
    setExtending(true)
    if (await update(api.setQuoteValidUntil(quote.id, extendedValidUntil(quote.validUntil, today)))) {
      setExtendedId(quote.id)
    }
    setExtending(false)
  }

  const nextStep = useCaseNextStep(caseData, hasConfirmed)
  const billingFirst = hasConfirmed || nextStep !== null
  const blocked = Boolean(open && caseData.summary?.outdatedCreditQuotes?.includes(open.id))
  const unsent = open !== undefined && sendPhase(findOpen('quote', open.id)) === 'unsent'
  const quoteAction = (style: string) => {
    if (open?.status !== 'sent' || !open.shareToken || blocked || caseData.archivedAt) {
      return null
    }
    if (open.expired) {
      return (
        <button type="button" className={`button ${style} button--${billingFirst ? 'secondary' : 'primary'}`} disabled={extending} onClick={() => void extend(open)}>
          延長 30 天
        </button>
      )
    }
    if (unsent) {
      return (
        <Link className={`button ${style} button--${billingFirst ? 'secondary' : 'primary'}`} to={quotePath(open.id, caseData.id)}>
          去傳給業主
        </Link>
      )
    }
    const waited = open.sentAt ? daysWaitingSince(open.sentAt, today) : 0
    const due = open.id === extendedId || expiryNeedsReminder(open, today) || waitedTooLong(waited)
    return due && !remindedRecently(open, today) ? (
      <LineShareLink className={`button ${style} button--line`} token={open.shareToken} message={quoteReminderMessage(caseData, open, shareUrl(open.shareToken))} onShared={() => void update(api.recordQuoteReminder(open.id))}>
        LINE 提醒業主
      </LineShareLink>
    ) : null
  }
  const barAction = billingFirst ? null : quoteAction('')
  const quoteTone = nextStep || barAction ? 'button--secondary' : 'button--primary'

  async function handleCreate() {
    try {
      const quote = await casePageApi.createQuote(caseData.id)
      navigate(quotePath(quote.id, caseData.id))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function startContract() {
    try {
      const contract = await contractsApi.start(caseData.id)
      navigate(contractPath(contract.id))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const missesContract = contracts?.length === 0 && !caseData.acceptedAt && !caseData.archivedAt
  const offersContract = missesContract && canRevise && nextStep !== null

  const shown = open ?? quotes?.[0]
  const older = quotes?.filter((quote) => quote !== shown) ?? []
  const signed = shown?.status === 'confirmed' ? undefined : older.find((quote) => quote.status === 'confirmed')
  const showsContract = Boolean(signed || caseData.summary?.approvedChangeTotal || caseData.summary?.pendingChangeTotal)
  const estimateRow = (
    <Link className="group__link measure-link" to={estimatePath(caseData.id)}>
      <span className="group__main">
        <span className="group__title">概算{estimate && <> <StatusBadge {...estimateStatus(estimate)} /></>}</span>
        {estimate ? <span className="muted">{estimateSummary(estimate)}</span> : !shown && <span className="muted">第一次見面先給價格範圍，不是報價</span>}
        {estimate?.status === 'sent' && estimate.givenAt && <span className="muted">{openedLabel(findOpen('estimate', estimate.id))}</span>}
      </span>
      <span aria-hidden="true">›</span>
    </Link>
  )

  return (
    <section className="stack">
      <ErrorText message={error} />
      {quotes?.length === 0 && estimateRow}
      {quotes?.length === 0 && <EmptySketch title="還沒有報價" rows={sampleRows} />}
      {caseData.summary && showsContract && <ContractNow summary={caseData.summary} />}
      {quotes && <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="quote" versions={quotes} onChanged={onChanged} />}
      {shown && (
        <QuoteCard quote={shown} caseData={caseData} replacedVersion={revisedVersion} signedVersion={signed?.version ?? 0} totalAbove={showsContract && shown.status === 'confirmed'} blocked={blocked} link={findOpen('quote', shown.id)} today={today}>
          {canRevise ? (
            <button type="button" className="button button--secondary button--small" onClick={() => void handleCreate()}>
              照這份做第 {shown.version + 1} 版
            </button>
          ) : (
            billingFirst && quoteAction('button--small')
          )}
        </QuoteCard>
      )}
      {older.length > 0 && (
        <details className="fold-list">
          <summary>
            <h2 className="fold-list__title">之前 {older.length} 版</h2>
            {signed && <span className="muted">第 {signed.version} 版已簽</span>}
          </summary>
          <ul className="group">
            {older.map((quote) => (
              <li key={quote.id}>
                <Link className="group__link" to={quotePath(quote.id, caseData.id)}>
                  <span className="group__main">
                    <span className="group__title">
                      第 {quote.version} 版 <StatusBadge status={quote.status} label={quote.status === 'superseded' && quote.version === revisedVersion ? '改版中' : undefined} />
                    </span>
                    {quote.confirmedBy && (
                      <span className="muted">
                        {quote.confirmedBy} 於 {formatNearDateTime(quote.confirmedAt)} 確認
                      </span>
                    )}
                  </span>
                  <Money amount={quote.total} />
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {quotes && (
        <Suspense fallback={null}>
          <LaterItemsCard caseData={caseData} />
        </Suspense>
      )}
      {contracts && <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="construction_contract" versions={contracts} onChanged={onChanged} />}
      {contracts && (contracts.length > 0 || (missesContract && !offersContract)) && (
        <ContractRow contracts={contracts} findOpen={findOpen} today={today} onStart={() => void startContract()} />
      )}
      {shown && estimateRow}
      {quotes && (nextStep || !canRevise) && (
        <ActionBar>
          {offersContract ? (
            <button type="button" className="button button--secondary" onClick={() => void startContract()}>
              做工程合約書
            </button>
          ) : canRevise ? null : open ? (
            <Link className={`button ${quoteTone}`} to={quotePath(open.id, caseData.id)} aria-label={`${open.status === 'draft' ? '繼續編輯' : '看'}第 ${open.version} 版報價`}>
              {`${open.status === 'draft' ? '編輯' : '看'}第 ${open.version} 版`}
            </Link>
          ) : (
            <button type="button" className={`button ${quoteTone}`} onClick={() => void handleCreate()}>
              建立報價
            </button>
          )}
          {barAction}
          {nextStep && (
            <Link className="button button--primary" to={nextStep.to} aria-label={nextStep.about && `${wholeAmounts(nextStep.label)}：${nextStep.about}`}>
              {wholeAmounts(nextStep.label)}
            </Link>
          )}
        </ActionBar>
      )}
    </section>
  )
}

export default QuotesTab
