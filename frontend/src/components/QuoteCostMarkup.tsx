import { useEffect, useRef, useState } from 'react'
import { firstPicked, marginOfMarkup, markedUpPrice, markUpDrafts, markupLines, maxMarkupPercent, parseMarkup } from '../lib/costMarkup.ts'
import { unbrokenMoney } from '../lib/format.ts'
import type { DraftItem } from '../lib/items.ts'
import { revealHeading } from '../lib/reveal.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'

type Props = {
  open: boolean
  drafts: DraftItem[]
  onChange: (drafts: DraftItem[]) => void
  onClose: () => void
}

type Applied = { before: DraftItem[]; after: DraftItem[]; count: number; percent: number }

function MarkupForm({ drafts, onApply, onClose }: { drafts: DraftItem[]; onApply: (applied: Applied) => void; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null)
  const [typed, setTyped] = useState('')
  const lines = markupLines(drafts)
  const [picked, setPicked] = useState(() => firstPicked(lines))
  const { percent, problem } = parseMarkup(typed)
  const chosen = lines.filter(({ key }) => picked.includes(key))
  const planned = percent === null ? null : markUpDrafts(drafts, picked, percent)
  const withoutCost = drafts.filter(({ deduction }) => !deduction).length - lines.length
  const { form } = useKeepTyping<HTMLDivElement>({ value: typed.trim(), what: '還沒套用的加成' })

  useEffect(() => revealHeading(panel.current), [])

  function toggle(key: string) {
    setPicked(picked.includes(key) ? picked.filter((other) => other !== key) : [...picked, key])
  }

  return (
    <section ref={panel} tabIndex={-1} className="card stack price-adjust" aria-label="用成本定單價">
      <h2 className="section-title">用成本定單價</h2>
      <p className="hint">單價 = 成本再加上幾成，只改這份草稿。業主看不到成本，也看不到加了多少。</p>
      <div ref={form} className="stack">
        <label className="field">
          <span>成本往上加（%）</span>
          <input className="input" inputMode="numeric" placeholder="例：20，就是加兩成" value={typed} aria-invalid={problem !== ''} onChange={(event) => setTyped(event.target.value)} />
          <span className={problem ? 'error-text' : 'hint'}>
            {problem || (percent === null ? `最多 ${maxMarkupPercent}%；無條件進位到元，滿 1,000 元進位到十元。` : `加 ${percent}%，毛利約 ${marginOfMarkup(percent)}%。無條件進位到元，滿 1,000 元進位到十元。`)}
          </span>
        </label>
        <div className="cost-markup__head">
          <strong role="status">
            勾了 {chosen.length} 項，共 {lines.length} 項有成本
          </strong>
          <button type="button" className="button button--quiet button--small" onClick={() => setPicked(chosen.length === lines.length ? [] : lines.map(({ key }) => key))}>
            {chosen.length === lines.length ? '全部不勾' : '全部勾'}
          </button>
        </div>
        <ul className="price-adjust__list" aria-label="要定單價的項目">
          {lines.map(({ key, label, cost, price }) => {
            const next = percent === null || !picked.includes(key) ? price : markedUpPrice(cost, percent)
            return (
              <li key={key}>
                <label className="checkbox cost-markup__line">
                  <input type="checkbox" checked={picked.includes(key)} onChange={() => toggle(key)} />
                  <span>
                    {label}
                    <span className="muted">
                      成本 {unbrokenMoney(cost)}，{next !== price && price > 0 && `${unbrokenMoney(price)} → `}
                      {next > 0 ? <b>單價 {unbrokenMoney(next)}</b> : '還沒定單價'}
                    </span>
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        {withoutCost > 0 && <p className="hint">另外 {withoutCost} 項還沒填成本，不會動。</p>}
      </div>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          取消
        </button>
        <button
          type="button"
          className="button button--primary"
          disabled={!planned || planned.count === 0}
          onClick={() => planned && percent !== null && onApply({ before: drafts, after: planned.drafts, count: planned.count, percent })}
        >
          {planned && planned.count > 0 ? `定 ${planned.count} 項的單價` : '定單價'}
        </button>
      </div>
    </section>
  )
}

function QuoteCostMarkup({ open, drafts, onChange, onClose }: Props) {
  const [applied, setApplied] = useState<Applied | null>(null)

  return (
    <>
      {applied?.after === drafts && (
        <div className="notice notice--action" role="status">
          <span>
            {applied.count} 項的單價改成成本加 {applied.percent}%，檢查後記得按「儲存」。
          </span>
          <button
            type="button"
            className="button button--secondary button--small"
            onClick={() => {
              onChange(applied.before)
              setApplied(null)
            }}
          >
            復原
          </button>
        </div>
      )}
      {open && (
        <MarkupForm
          drafts={drafts}
          onClose={onClose}
          onApply={(next) => {
            setApplied(next)
            onChange(next.after)
            onClose()
          }}
        />
      )}
    </>
  )
}

export default QuoteCostMarkup
