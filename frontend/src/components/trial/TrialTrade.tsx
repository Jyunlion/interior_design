import { useState } from 'react'
import { formatAmount, formatMoney, parseWholeNumber } from '../../lib/format.ts'
import { withTax, type CutCostAnswer, type TrialEdit, type TrialSection } from '../../lib/quoteTrial.ts'
import { maxTradeCut } from '../../lib/quoteTrialDraft.ts'
import TrialItem from './TrialItem.tsx'

type Props = {
  section: TrialSection
  open: boolean
  openKey: string | null
  taxRate: number
  showMargin: boolean
  onToggle: () => void
  onOpenItem: (key: string | null) => void
  onEdit: (key: string, edit: TrialEdit | null, done: boolean) => void
  cutCost: CutCostAnswer | null
  onCut: (percent: number) => void
  onCutCost: (answer: CutCostAnswer | null) => void
}

const cutCostAnswers: { answer: CutCostAnswer | null; label: string }[] = [
  { answer: null, label: '不變' },
  { answer: 'same-rate', label: '照原本毛利率估' },
  { answer: 'unknown', label: '還不知道' },
]

const usualCuts = [3, 5, 10]

function cutOf(text: string): number | null {
  const percent = text.trim() ? parseWholeNumber(text.replace(/[%％]$/, '')) : 0
  return percent !== null && percent >= 0 && percent <= maxTradeCut ? percent : null
}

function TrialTrade({ section: { section, lines, before, after, cut }, open, openKey, taxRate, showMargin, cutCost, onToggle, onOpenItem, onEdit, onCut, onCutCost }: Props) {
  const [own, setOwn] = useState(cut > 0 && !usualCuts.includes(cut) ? String(cut) : '')
  const saved = lines.filter(({ edit }) => !edit).reduce((sum, line) => sum + line.before - line.after, 0)
  const cutsCost = showMargin && cut > 0 && lines.some(({ item, edit }) => !edit && item.unitCost?.trim())
  return (
    <section className="trial-trade" aria-label={section} data-trade={section}>
      <h2 className="trial-trade__head">
        <button type="button" aria-expanded={open} onClick={onToggle}>
          <span className="trial-trade__name">{section}</span>
          <span className="trial-trade__count">{lines.length} 項</span>
          <span className="trial-trade__amount">
            {before !== after && <s>{formatAmount(before)}</s>} <strong>{formatMoney(after)}</strong>
          </span>
          <span className="trade-group__chevron" aria-hidden="true" />
        </button>
      </h2>
      {open && (
        <>
          <ul className="trial-trade__items">
            {lines.map((line) => (
              <TrialItem
                key={line.key}
                line={line}
                open={openKey === line.key}
                taxRate={taxRate}
                showMargin={showMargin}
                onToggle={() => onOpenItem(openKey === line.key ? null : line.key)}
                onEdit={(edit, done) => onEdit(line.key, edit, done)}
              />
            ))}
          </ul>
          <div className="trial-cut" role="group" aria-label={`${section}整個降價`}>
            <span className="trial-cut__label">
              整個{section}降價
              {cut > 0 && <span className="muted"> {taxRate > 0 && '含稅 '}{formatAmount(-withTax(saved, taxRate))}</span>}
            </span>
            <span className="trial-cut__choices">
              {usualCuts.map((percent) => (
                <button
                  key={percent}
                  type="button"
                  className={cut === percent && !own ? 'chip-link chip-link--active' : 'chip-link'}
                  aria-pressed={cut === percent && !own}
                  onClick={() => {
                    setOwn('')
                    onCut(cut === percent ? 0 : percent)
                  }}
                >
                  {percent}%
                </button>
              ))}
              <span className="trial-cut__own">
                <input
                  className="input"
                  inputMode="numeric"
                  aria-label={`${section}降幾 %`}
                  placeholder="其他"
                  value={own}
                  aria-invalid={cutOf(own) === null || undefined}
                  onChange={(event) => {
                    setOwn(event.target.value)
                    onCut(cutOf(event.target.value) ?? 0)
                  }}
                />
                %
              </span>
            </span>
            {cutsCost && (
              <div className="trial-cost no-print" role="group" aria-label={`${section}降價後的成本`}>
                <span className="trial-cut__label">成本</span>
                {cutCostAnswers.map(({ answer, label }) => (
                  <button key={label} type="button" className={cutCost === answer ? 'chip-link chip-link--active' : 'chip-link'} aria-pressed={cutCost === answer} onClick={() => onCutCost(answer)}>
                    {label}
                  </button>
                ))}
                {cutCost === null && <p className="hint">降的都從毛利扣</p>}
              </div>
            )}
            {showMargin && cut > 0 && <p className="hint no-print">只降給這位客人，項目庫的單價不變。</p>}
            {cutOf(own) === null && <p className="error">填 1 到 {maxTradeCut} 的整數</p>}
          </div>
        </>
      )}
    </section>
  )
}

export default TrialTrade
