import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { cashGapApi, type CaseCashGap, type CashGapSuggestion, type InstallmentTermsChange } from '../../api/cashGap.ts'
import { errorMessage } from '../../api/request.ts'
import type { Payments } from '../../api/types.ts'
import { clientKnowsText, leftOutText, lowestText, missingLine, suggestionResult, suggestionText, undone } from '../../lib/cashGap.ts'
import { cashOutlook, dayBalances } from '../../lib/cashPicture.ts'
import { termsMismatchWarning } from '../../lib/milestoneSplit.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import HelpFold from '../HelpFold.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import UndoNotice from '../UndoNotice.tsx'
import CashPicture from './CashPicture.tsx'
import '../../styles/cash-gap.css'

export type CaseCashGapProps = {
  caseId: number
  basis: object
  terms: string
  unsaved: boolean
  framed?: boolean
  onChanged: (payments: Payments) => void
}

const pictureWords = { balance: '收付結餘', short: '起要先墊', roughAfter: Infinity }

function GapPicture({ gap }: { gap: CaseCashGap }) {
  const { days, outlook } = useMemo(() => {
    const flow = { today: gap.today, days: gap.days, weeks: [{ items: gap.items }] }
    const balances = dayBalances(flow, gap.opening, 'all')
    return { days: balances, outlook: cashOutlook(balances, flow, 'all') }
  }, [gap])
  return <CashPicture days={days} opening={gap.opening} known outlook={outlook} words={pictureWords} />
}

function UsualOrderHint({ gap }: { gap: CaseCashGap }) {
  return gap.usualOrder ? <p className="hint">還沒排進場，先照平常的工種順序和天數推算。</p> : null
}

function NotSure({ gap, caseId }: { gap: CaseCashGap; caseId: number }) {
  return (
    <>
      <p className="cash-gap__answer" role="status">
        <strong>還看不準</strong>
        {gap.atLeast ? <span>光是已經知道的，就至少要先墊 {gap.atLeast / 10_000} 萬。</span> : null}
      </p>
      {gap.atLeast ? <UsualOrderHint gap={gap} /> : null}
      <p className="hint">補齊下面這些，就看得出最多要先墊多少：</p>
      <ul className="group">
        {gap.missing.map((missing) => {
          const { text, to, label } = missingLine(missing, caseId, gap.quote === 'confirmed')
          return (
            <li key={missing.reason}>
              {to ? (
                <Link className="group__link" to={to}>
                  <span className="group__main">{text}</span>
                  <span className="group__aside">{label}</span>
                </Link>
              ) : (
                <div className="group__link">{text}</div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

type SuggestionsProps = { gap: CaseCashGap; unsaved: boolean; busy: boolean; onApply: (suggestion: CashGapSuggestion) => void }

function Suggestions({ gap, unsaved, busy, onApply }: SuggestionsProps) {
  const { lowest, suggestions, quote } = gap
  if (!lowest || lowest.amount >= 0) {
    return null
  }
  if (suggestions.length === 0) {
    return <p className="hint">調分期補不回來。可以和師傅談晚一點付，或先準備這筆錢。</p>
  }
  const caution = clientKnowsText(quote)
  return (
    <div className="cash-gap__suggestions">
      <h3 className="section-title">可以這樣調</h3>
      {caution && <p className="hint">{caution}</p>}
      {unsaved && <p className="notice">剛改的還沒儲存，上面照已儲存的算。先儲存才能套用。</p>}
      <ul className="group">
        {suggestions.map((suggestion) => {
          const text = suggestionText(suggestion)
          return (
            <li key={text} className="cash-gap__suggestion">
              <span className="group__main">
                <span>{text}</span>
                <strong>{suggestionResult(lowest, suggestion)}</strong>
              </span>
              <button type="button" className="button button--secondary button--small" aria-label={`套用：${text}`} disabled={busy || unsaved} onClick={() => onApply(suggestion)}>
                套用
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

type Applied = { label: string; done: string; back: InstallmentTermsChange[] }

function CaseCashGapCard({ caseId, basis, terms, unsaved, framed = false, onChanged }: CaseCashGapProps) {
  const [gap, setGap] = useState<CaseCashGap | null>(null)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState<Applied | null>(null)
  const [applications, setApplications] = useState(0)
  const [amounts, setAmounts] = useState<number[]>([])
  const saving = useSingleRun()
  const { load } = useFreshLoad(
    basis,
    () => cashGapApi.caseCashGap(caseId),
    (loaded) => {
      setGap(loaded)
      setFailed(false)
    },
    () => setFailed(true),
  )
  useWhenRecorded(caseId, load)

  async function change(changes: InstallmentTermsChange[], next: Applied | null) {
    try {
      const payments = await cashGapApi.changeInstallmentTerms(caseId, { changes })
      setError('')
      setApplied(next)
      setAmounts(next ? payments.milestones.map(({ amount }) => amount) : [])
      onChanged(payments)
    } catch (failure) {
      setError(errorMessage(failure))
      setApplied(null)
      await load()
    }
  }

  function apply(suggestion: CashGapSuggestion) {
    setApplications((count) => count + 1)
    void saving.run(() => change(suggestion.changes, { label: suggestionText(suggestion), done: '已套用', back: undone(suggestion) }))
  }

  function undo() {
    if (applied) {
      void saving.run(() => change(applied.back, null))
    }
  }

  const termsWarning = termsMismatchWarning(terms, amounts, amounts.reduce((sum, amount) => sum + amount, 0))

  return (
    <section className={framed ? 'card cash-gap' : 'cash-gap'} aria-label="會不會要先墊錢">
      <UndoNotice removal={{ removedLabel: applied?.label ?? '', removals: applications, undo, done: applied?.done }} />
      <ErrorText message={error} />
      {termsWarning && <p className="notice notice--warning">{termsWarning}</p>}
      {failed && <LoadRetryNotice text="收付沒載入，看不出要不要先墊錢。" onRetry={load} />}
      {!gap && !failed && <p className="muted">載入中…</p>}
      {gap && !gap.lowest && <NotSure gap={gap} caseId={caseId} />}
      {gap?.lowest && (
        <>
          <p className="cash-gap__answer" role="status">
            <strong className={gap.lowest.amount < 0 ? 'text-danger' : undefined}>{lowestText({ ...gap, lowest: gap.lowest })}</strong>
          </p>
          <UsualOrderHint gap={gap} />
          <GapPicture gap={gap} />
          {gap.leftOut.map((left) => (
            <p key={left.reason} className="hint">
              {leftOutText(left)}
            </p>
          ))}
          <Suggestions gap={gap} unsaved={unsaved} busy={saving.busy} onApply={apply} />
        </>
      )}
      <HelpFold topic="怎麼算的">
        只看這一案的工程款、工錢和材料費。業主請款後 7 天付，師傅照談好的時間付，沒談就算完工那天，和「現金流預估」同一個算法。設計費、代墊款、押金和工作室開銷不算。只有你看得到。
      </HelpFold>
    </section>
  )
}

export default CaseCashGapCard
