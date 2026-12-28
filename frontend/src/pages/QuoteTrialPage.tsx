import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { saveClientLimit } from '../api/clientLimit.ts'
import type { Case, Quote } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import ItemActionsMenu from '../components/ItemActionsMenu.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import TrialCard from '../components/trial/TrialCard.tsx'
import TrialDiscount from '../components/trial/TrialDiscount.tsx'
import TrialMargin from '../components/trial/TrialMargin.tsx'
import TrialSummary from '../components/trial/TrialSummary.tsx'
import TrialTrade from '../components/trial/TrialTrade.tsx'
import { keepAgenda } from '../lib/agendaPath.ts'
import { applyQuoteTrial, trialBase, trialContent } from '../lib/applyQuoteTrial.ts'
import { separateDesignFeeNote } from '../lib/budgetGap.ts'
import { inWanText } from '../lib/budgetTape.ts'
import { trialTarget } from '../lib/clientLimit.ts'
import { quotePath } from '../lib/quoteLinks.ts'
import { discountToFit, newTrial, trialTouched, tryQuote, withCut, withCutCost, withEdit, type QuoteTrial, type TrialEdit } from '../lib/quoteTrial.ts'
import { loadLocalTrial, saveLocalTrial, saveWithClient, wasWithClient } from '../lib/quoteTrialDraft.ts'
import { bringIntoView, scrollBehavior } from '../lib/reveal.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/items-editor.css'
import '../styles/quote-trial.css'
import { casePageApi } from '../api/casePage.ts'
import { quotesApi } from '../api/quotes.ts'
import { errorMessage } from '../api/request.ts'

const openAllUpTo = 12

function QuoteTrialPage() {
  const quoteId = Number(useParams().quoteId)
  const [params] = useSearchParams()
  const loaded = useLoaded(`trial:${quoteId}`, async () => {
    const quote = await quotesApi.getQuote(quoteId)
    return { quote, caseData: await casePageApi.getCase(quote.caseId) }
  })
  const back = keepAgenda(quotePath(quoteId, loaded.value?.quote.caseId ?? Number(params.get('case'))), params)

  if (loaded.missing) {
    return <MissingCasePage title="試算到預算內" />
  }
  if (!loaded.value) {
    return (
      <main className="page">
        <PageHeader title="試算到預算內" backTo={back} />
        {loaded.phase === 'failed' ? <LoadRetryNotice text={loaded.error} onRetry={loaded.reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  const { quote, caseData } = loaded.value
  if (quote.status !== 'draft' && quote.status !== 'sent') {
    const newer = quote.newer
    return (
      <main className="page">
        <PageHeader title="試算到預算內" backTo={back} />
        <p className="empty">{newer ? `這份已經換成第 ${newer.version} 版，請從新的那版試算。` : '簽過的報價不能再改，要追加或減項請開變更單。'}</p>
        <Link className="button button--primary button--block" to={newer ? quotePath(newer.id, quote.caseId) : `/cases/${quote.caseId}/change-orders/new`}>
          {newer ? `看第 ${newer.version} 版` : '開變更單'}
        </Link>
      </main>
    )
  }
  return <Trial key={quote.id} quote={quote} caseData={caseData} back={back} startTrade={params.get('trade') ?? ''} />
}

function Trial({ quote, caseData, back, startTrade }: { quote: Quote; caseData: Case; back: string; startTrade: string }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const wide = useWideScreen()
  const [base] = useState(() => trialBase(quote, trialContent(quote)))
  const [trial, setTrial] = useState(() => {
    const kept = loadLocalTrial(quote.id)
    return kept ? { ...kept, target: trialTarget(caseData, kept.target) } : newTrial(trialTarget(caseData))
  })
  const [budget, setBudget] = useState(caseData.budget ?? 0)
  const [notice, setNotice] = useState('')
  const [justSaid, setJustSaid] = useState(0)
  const [cleared, setCleared] = useState<QuoteTrial | null>(null)
  const [round, setRound] = useState(0)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [withClient, setWithClient] = useState(wasWithClient)
  const [error, setError] = useState('')
  const applying = useSingleRun()
  const list = useRef<HTMLDivElement>(null)
  const result = useMemo(() => tryQuote(base, trial), [base, trial])
  const { sections, before, after, problem } = result
  const [openTrades, setOpenTrades] = useState<string[]>(() => {
    if (startTrade) {
      return [startTrade]
    }
    return base.drafts.length <= openAllUpTo || wide ? sections.map(({ section }) => section) : sections.slice(0, 1).map(({ section }) => section)
  })
  const touched = trialTouched(trial)
  const showMargin = touched && !withClient
  const taxed = base.taxRate > 0
  const over = trial.target > 0 && after.total > trial.target
  const targetText = `${inWanText(trial.target)} 萬`

  useEffect(() => {
    const trade = startTrade && list.current?.querySelector<HTMLElement>(`[data-trade="${CSS.escape(startTrade)}"]`)
    if (trade) {
      bringIntoView(trade, 'start', scrollBehavior())
    }
  }, [startTrade])

  function change(next: QuoteTrial) {
    setTrial(next)
    setNotice('')
    setCleared(null)
    setError('')
    saveLocalTrial(quote.id, next)
  }

  async function keepLimit(limit: number, asBudget: boolean) {
    try {
      await saveClientLimit(quote.caseId, { limit, asBudget })
      if (asBudget) {
        setBudget(limit)
        setJustSaid(0)
        setNotice(`案件的業主預算已改成 ${inWanText(limit)} 萬`)
      }
    } catch (failure) {
      setError(`「最多 ${inWanText(limit)} 萬」還沒存進案件：${errorMessage(failure)}`)
    }
  }

  function sitWithClient(together: boolean) {
    setWithClient(together)
    saveWithClient(together)
  }

  function aimAt(target: number) {
    change({ ...trial, target })
    setJustSaid(target)
    void keepLimit(target, false)
  }

  function edit(key: string, next: TrialEdit | null, done: boolean) {
    change(withEdit(trial, key, next))
    if (done) {
      setOpenKey(null)
    }
  }

  function clear() {
    change({ ...newTrial(trial.target), id: trial.id })
    setOpenKey(null)
    setCleared(trial)
    setRound(round + 1)
  }

  function undoClear(original: QuoteTrial) {
    change(original)
    setRound(round + 1)
  }

  function toggleTrade(section: string) {
    setOpenTrades((open) => (open.includes(section) ? open.filter((name) => name !== section) : [...open, section]))
  }

  async function apply() {
    if (problem) {
      setError(problem)
      return
    }
    try {
      const applied = await applyQuoteTrial(quote, trial)
      void navigate(keepAgenda(quotePath(applied.quote.id, applied.quote.caseId), params), { replace: true, state: { quoteNotice: applied.notice } })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const note = [separateDesignFeeNote(caseData.summary?.designPaidTotal), before.designCredit > 0 ? '已扣設計費折抵' : '', quote.status === 'sent' && before.total !== quote.total ? '設計費折抵照新的約定算' : ''].filter(Boolean).join('・')

  return (
    <main className="page page--with-bar page--wide quote-trial">
      <PageHeader
        title="試算到預算內"
        backTo={back}
        actions={
          <ItemActionsMenu
            label="試算的其他動作"
            bare
            actions={[
              ...(trial.target > 0 && trial.target !== budget ? [{ label: `業主預算也改成 ${targetText}`, onSelect: () => void keepLimit(trial.target, true) }] : []),
              { label: '全部回到原本', disabled: !touched, onSelect: clear },
            ]}
          />
        }
      />
      <TrialCard target={trial.target} original={before.total} now={after.total} taxed={taxed} note={note} onTarget={aimAt} />
      {justSaid > 0 && justSaid !== budget && (
        <div className="notice notice--action" role="group" aria-label="要不要改案件的業主預算">
          <span>{budget > 0 ? `案件的業主預算還是 ${inWanText(budget)} 萬，也改成 ${targetText}嗎？` : `案件還沒填業主預算，也填 ${targetText}嗎？`}</span>
          <span className="trial-budget-ask">
            <button type="button" className="button button--quiet button--small" onClick={() => setJustSaid(0)}>
              不用
            </button>
            <button type="button" className="button button--secondary button--small" onClick={() => void keepLimit(justSaid, true)}>
              {budget > 0 ? '一起改' : '一起填'}
            </button>
          </span>
        </div>
      )}
      {cleared && (
        <div className="notice notice--action" role="status">
          <span>已全部回到原本</span>
          <button type="button" className="button button--quiet button--small" onClick={() => undoClear(cleared)}>
            復原
          </button>
        </div>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {result.gone > 0 && <p className="notice">報價改過了，上次試的有 {result.gone} 項已經不在報價裡。</p>}
      <div className="quote-trial__body">
        <div ref={list} className="quote-trial__list">
          <div className="quote-trial__lead">
            <p className="hint">點一項調整，金額大的在前{taxed && '。項目是未稅價'}</p>
            <button type="button" className={withClient ? 'chip-link chip-link--active' : 'chip-link'} aria-pressed={withClient} onClick={() => sitWithClient(!withClient)}>
              業主在旁邊
            </button>
          </div>
          {sections.map((section) => (
            <TrialTrade
              key={`${section.section}:${round}`}
              section={section}
              open={openTrades.includes(section.section)}
              openKey={openKey}
              taxRate={base.taxRate}
              showMargin={showMargin}
              onToggle={() => toggleTrade(section.section)}
              onOpenItem={setOpenKey}
              onEdit={edit}
              cutCost={trial.cutCosts?.[section.section] ?? null}
              onCut={(percent) => change(withCut(trial, section.section, percent))}
              onCutCost={(answer) => change(withCutCost(trial, section.section, answer))}
            />
          ))}
        </div>
        <div className="quote-trial__side">
          <TrialDiscount
            discount={trial.discount ?? (base.discount > 0 ? String(base.discount) : '')}
            original={base.discount}
            fit={over ? discountToFit(result, trial.target, base.taxRate) : null}
            targetText={targetText}
            taxed={taxed}
            onChange={(discount) => change({ ...trial, discount })}
          />
          {touched && <TrialSummary result={result} taxed={taxed} />}
        </div>
      </div>
      <ErrorText message={error} reveal />
      <ActionBar notice={showMargin && <TrialMargin margin={result.margin} />}>
        <span className="action-bar__total">
          試算後{taxed && '（含稅）'}
          <Money amount={after.total} />
        </span>
        <button type="button" className="button button--primary" disabled={!touched || applying.busy} aria-busy={applying.busy} onClick={() => void applying.run(apply)}>
          {applying.busy ? '處理中…' : !touched ? '先調一項看看' : quote.status === 'sent' ? `改成第 ${quote.version + 1} 版` : '放進報價草稿'}
        </button>
      </ActionBar>
    </main>
  )
}

export default QuoteTrialPage
