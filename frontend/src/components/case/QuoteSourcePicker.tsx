import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { CreateQuoteInput, QuoteSource } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'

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

export default QuoteSourcePicker
