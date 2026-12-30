import { useEffect, useRef, useState } from 'react'
import type { DraftItem } from '../lib/items.ts'
import { adjustDrafts, defaultPriceAdjustSettings, draftTrades, parseRule, type PriceAdjustSettings } from '../lib/priceAdjust.ts'
import { revealHeading } from '../lib/reveal.ts'
import { PriceAdjustForm, PriceAdjustPreview } from './PriceAdjustForm.tsx'

export type PriceAdjustProps = {
  open: boolean
  drafts: DraftItem[]
  onChange: (drafts: DraftItem[]) => void
  onClose: () => void
}

type Applied = { before: DraftItem[]; after: DraftItem[]; count: number; clamped: number }

function QuotePriceAdjust({ open, drafts, onChange, onClose }: PriceAdjustProps) {
  const panel = useRef<HTMLElement>(null)
  const [settings, setSettings] = useState<PriceAdjustSettings>(defaultPriceAdjustSettings)
  const [applied, setApplied] = useState<Applied | null>(null)
  const trades = draftTrades(drafts)
  const { rule, problem } = parseRule(settings)
  const planned = rule ? adjustDrafts(drafts, settings, rule) : null
  const undoable = applied !== null && applied.after === drafts

  useEffect(() => {
    if (open) {
      revealHeading(panel.current)
    }
  }, [open])

  function close() {
    onClose()
    setSettings(defaultPriceAdjustSettings)
  }

  function apply() {
    if (!planned || planned.changes.length === 0) {
      return
    }
    setApplied({ before: drafts, after: planned.drafts, count: planned.changes.length, clamped: planned.changes.filter((change) => change.clamped).length })
    onChange(planned.drafts)
    close()
  }

  function undo() {
    if (!applied) {
      return
    }
    onChange(applied.before)
    setApplied(null)
  }

  return (
    <>
      {undoable && (
        <div className="notice notice--action" role="status">
          <span>
            已調整 {applied.count} 項{applied.clamped > 0 ? `，其中 ${applied.clamped} 項變成 0 元` : ''}，檢查後記得按「儲存」。
          </span>
          <button type="button" className="button button--secondary button--small" onClick={undo}>
            復原
          </button>
        </div>
      )}
      {open && (
        <section ref={panel} tabIndex={-1} className="card stack price-adjust" aria-label="依工種調價">
          <h2 className="section-title">依工種調價</h2>
          <p className="hint">只改這份草稿。調低的只算這位客人，不會改項目庫。</p>
          <PriceAdjustForm trades={trades} settings={settings} problem={problem} onChange={setSettings} />
          {planned && <PriceAdjustPreview changes={planned.changes} />}
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={close}>
              取消
            </button>
            <button type="button" className="button button--primary" disabled={!planned || planned.changes.length === 0} onClick={apply}>
              {planned && planned.changes.length > 0 ? `套用到草稿（${planned.changes.length} 項）` : '套用到草稿'}
            </button>
          </div>
        </section>
      )}
    </>
  )
}

export default QuotePriceAdjust
