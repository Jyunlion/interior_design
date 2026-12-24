import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { contractsApi } from '../../api/contracts.ts'
import { api, errorMessage, estimatesApi } from '../../api/client.ts'
import type { Case, ConstructionContract, CreateQuoteInput, Estimate, Measurement, Quote, QuoteSource } from '../../api/types.ts'
import { estimatePath, estimateStatus, rangeText } from '../../lib/estimates.ts'
import { contractPath } from '../../lib/contractStatus.ts'
import { formatNearDateTime, todayInTaipei, wholeAmounts } from '../../lib/format.ts'
import { formatTenths, matchesSaved, totalPingTenths } from '../../lib/measurements.ts'
import { loadLocalMeasurements } from '../../lib/localDrafts.ts'
import { openedLabel, useLinkOpens } from '../../lib/linkOpens.ts'
import { useCaseNextStep } from '../../lib/useCaseNextStep.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import ContractRow from './ContractRow.tsx'
import DocumentQuestions from './DocumentQuestions.tsx'
import SurfacesLink from './SurfacesLink.tsx'
import { quotePath } from '../../lib/quoteLinks.ts'

function estimateSummary({ version, total, taxRate }: Estimate): string {
  return `第 ${version} 版・${total.high > 0 ? `${rangeText(total)}${taxRate > 0 ? '（含稅）' : '（未稅）'}` : '還沒填金額'}`
}

function QuotesTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [error, setError] = useState('')
  const [spaces, setSpaces] = useState<Measurement[] | null>(null)
  const [unsavedSpaces, setUnsavedSpaces] = useState(false)
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [contracts, setContracts] = useState<ConstructionContract[] | null>(null)
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    api
      .listQuotes(caseData.id)
      .then(setQuotes)
      .catch((failure) => setError(errorMessage(failure)))
    api
      .listMeasurements(caseData.id)
      .then((listed) => {
        const saved = Array.isArray(listed) ? listed : []
        const local = loadLocalMeasurements(caseData.id)
        setSpaces(saved)
        setUnsavedSpaces(local !== null && !matchesSaved(local.drafts, saved))
      })
      .catch(() => setSpaces([]))
    estimatesApi
      .list(caseData.id)
      .then((listed) => setEstimate(listed.estimates?.[0] ?? null))
      .catch(() => setEstimate(null))
  }, [caseData.id])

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

  const nextStep = useCaseNextStep(caseData, hasConfirmed)
  const quoteTone = nextStep ? 'button--secondary' : 'button--primary'

  async function handleCreate(copy?: CreateQuoteInput) {
    try {
      const quote = await api.createQuote(caseData.id, copy)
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

  return (
    <section className="stack">
      <ErrorText message={error} />
      <Link className="group__link measure-link" to={estimatePath(caseData.id)}>
        <span className="group__main">
          <span className="group__title">概算{estimate && <> <StatusBadge {...estimateStatus(estimate)} /></>}</span>
          <span className="muted">{estimate ? estimateSummary(estimate) : '第一次見面先給價格範圍，不是報價'}</span>
          {estimate?.status === 'sent' && estimate.givenAt && <span className="muted">{openedLabel(findOpen('estimate', estimate.id))}</span>}
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <Link className="group__link measure-link" to={`/cases/${caseData.id}/measurements`}>
        <span className="group__main">
          <span className="group__title">丈量尺寸</span>
          <span className="muted">
            {spaces && spaces.length > 0
              ? `${spaces.length} 個空間・地坪合計 ${formatTenths(totalPingTenths(spaces))} 坪，報價可帶入數量`
              : '自動算坪數、周長，報價可帶入'}
          </span>
          {unsavedSpaces && <span className="text-warning">這支手機有還沒儲存的丈量，點進去儲存</span>}
        </span>
        <span aria-hidden="true">›</span>
      </Link>
      <SurfacesLink caseId={caseData.id} />
      {quotes?.length === 0 && (
        <>
          <p className="empty">還沒有報價。從項目庫挑項目，或複製類似的舊案報價再改數量，幾分鐘就能做好第一版。</p>
          <QuoteSourcePicker caseId={caseData.id} onPick={handleCreate} />
        </>
      )}
      {quotes && <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="quote" versions={quotes} onChanged={onChanged} />}
      {quotes && quotes.length > 0 && (
        <ul className="group">
          {quotes.map((quote) => (
            <li key={quote.id}>
              <Link className="group__link" to={quotePath(quote.id, caseData.id)}>
                <span className="group__main">
                  <span className="group__title">
                    第 {quote.version} 版 <StatusBadge status={quote.status} label={quote.status === 'superseded' && quote.version === revisedVersion ? '改版中' : undefined} />
                    {quote.expired && <span className="badge badge--overdue">已過期</span>}
                  </span>
                  {quote.status === 'sent' && <span className="muted">{openedLabel(findOpen('quote', quote.id))}</span>}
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
      )}
      {contracts && <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="construction_contract" versions={contracts} onChanged={onChanged} />}
      {contracts && (contracts.length > 0 || (missesContract && !offersContract)) && (
        <ContractRow contracts={contracts} findOpen={findOpen} today={todayInTaipei()} onStart={() => void startContract()} />
      )}
      {canRevise && (
        <button type="button" className="button button--secondary button--block" onClick={() => handleCreate()}>
          建立新版本報價（複製已確認版）
        </button>
      )}
      {quotes && (nextStep || !canRevise) && (
        <ActionBar>
          {offersContract ? (
            <button type="button" className="button button--secondary" onClick={() => void startContract()}>
              做工程合約書
            </button>
          ) : canRevise ? null : open ? (
            <Link className={`button ${quoteTone}`} to={quotePath(open.id, caseData.id)}>
              {open.status === 'draft' ? `繼續編輯第 ${open.version} 版報價` : `查看第 ${open.version} 版報價`}
            </Link>
          ) : (
            <button type="button" className={`button ${quoteTone}`} onClick={() => handleCreate()}>
              建立報價
            </button>
          )}
          {nextStep && (
            <Link className="button button--primary" to={nextStep.to}>
              {wholeAmounts(nextStep.label)}
            </Link>
          )}
        </ActionBar>
      )}
    </section>
  )
}

type PickSource = (copy: CreateQuoteInput) => void

function QuoteSourcePicker({ caseId, onPick }: { caseId: number; onPick: PickSource }) {
  const [sources, setSources] = useState<QuoteSource[] | null>(null)
  const [chosen, setChosen] = useState<QuoteSource | null>(null)
  const [error, setError] = useState('')

  function handlePick(source: QuoteSource) {
    if (source.approvedChangeOrders > 0) {
      setChosen(source)
      return
    }
    onPick({ copyFromQuoteId: source.quoteId, includeApprovedChanges: false })
  }

  async function handleOpen() {
    try {
      setSources(await api.listQuoteSources(caseId))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (!sources) {
    return (
      <>
        <ErrorText message={error} />
        <button type="button" className="button button--secondary" onClick={handleOpen}>
          從過去案件複製報價
        </button>
      </>
    )
  }
  if (sources.length === 0) {
    return <p className="hint">還沒有其他案件的報價可以複製。</p>
  }
  if (chosen) {
    return <QuoteScopeChoice source={chosen} onPick={onPick} onBack={() => setChosen(null)} />
  }
  return (
    <section className="stack" aria-label="選擇要複製的報價">
      <ul className="group">
        {sources.map((source) => (
          <li key={source.quoteId}>
            <button type="button" className="group__link" onClick={() => handlePick(source)}>
              <span className="group__main">
                <span className="group__title">{source.caseName}</span>
                <span className="muted">
                  第 {source.version} 版・{source.itemCount} 項{source.areaPing > 0 ? `・${source.areaPing} 坪` : ''}
                </span>
                {source.approvedChangeOrders > 0 && <span className="muted">有 {source.approvedChangeOrders} 張已同意變更單</span>}
              </span>
              <Money amount={source.total} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function QuoteScopeChoice({
  source,
  onPick,
  onBack,
}: {
  source: QuoteSource
  onPick: PickSource
  onBack: () => void
}) {
  const [includeApprovedChanges, setIncludeApprovedChanges] = useState(true)
  const options = [
    {
      include: true,
      title: '含已同意變更單的最終項目',
      detail: `已確認報價加上 ${source.approvedChangeOrders} 張已同意變更單・${source.finalItemCount} 項`,
      total: source.finalTotal,
    },
    { include: false, title: '原始報價', detail: `第 ${source.version} 版・${source.itemCount} 項`, total: source.total },
  ]
  return (
    <section className="stack" aria-label="選擇複製範圍">
      <fieldset className="selection-choice stack">
        <legend className="group__title">複製「{source.caseName}」的哪一份？</legend>
        {options.map((option) => (
          <label
            key={option.title}
            className={`selection-option${includeApprovedChanges === option.include ? ' selection-option--picked' : ''}`}
          >
            <span className="checkbox">
              <input
                type="radio"
                name="quote-copy-scope"
                checked={includeApprovedChanges === option.include}
                onChange={() => setIncludeApprovedChanges(option.include)}
              />
              <strong>{option.title}</strong>
            </span>
            <span className="muted">
              {option.detail}・<Money amount={option.total} />
            </span>
          </label>
        ))}
      </fieldset>
      <p className="hint">追加的項目加在後面、減項從原項目扣掉；折讓不帶過來。</p>
      <button
        type="button"
        className="button button--primary"
        onClick={() => onPick({ copyFromQuoteId: source.quoteId, includeApprovedChanges })}
      >
        複製成新草稿
      </button>
      <button type="button" className="button button--secondary" onClick={onBack}>
        換一個案件
      </button>
    </section>
  )
}

export default QuotesTab
