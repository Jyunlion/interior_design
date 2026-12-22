import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'
import type { CatalogItem } from '../api/types.ts'
import type { DraftItem } from '../lib/items.ts'
import { applyOutletPlans, countText, outletChanges, planOutlet, planProblem, planSummary, type OutletCount, type OutletPlan, type OutletSetting } from '../lib/outletQuote.ts'
import ErrorText from './ErrorText.tsx'
import OutletPlanRow from './OutletPlanRow.tsx'
import '../styles/outlet-quote.css'

type Props = {
  counts: OutletCount[]
  items: DraftItem[]
  onApply: (items: DraftItem[], summary: string) => void
  onClose: () => void
}

function OutletItemsSheet({ counts, items, onApply, onClose }: Props) {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [settings, setSettings] = useState<Record<string, OutletSetting>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api
      .listCatalog('')
      .then((found) => active && setCatalog(found))
      .catch(() => {
        if (active) {
          setCatalog([])
          setLoadError('項目庫載入失敗，沒辦法帶出單價，可以自己填。')
        }
      })
    return () => {
      active = false
    }
  }, [])

  const changed = outletChanges(items, counts)
  const plans = catalog ? counts.map((count) => planOutlet(count, settings[count.kind] ?? {}, catalog, items)) : []
  const settled = (plan: OutletPlan) => plan.linked && !changed.some(({ key }) => key === plan.target?.key)
  const open = plans.filter((plan) => !settled(plan))
  const picked = open.filter((plan) => plan.picked)
  const done = plans.filter(settled)

  function configure(kind: string, setting: OutletSetting) {
    setError('')
    setSettings((current) => ({ ...current, [kind]: { ...current[kind], ...setting } }))
  }

  function apply() {
    const problem = picked.map(planProblem).find(Boolean)
    if (picked.length === 0 || problem) {
      setError(problem || '先勾選要加進報價的項目')
      return
    }
    onApply(applyOutletPlans(items, picked), planSummary(picked))
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉開關插座帶入" onClick={onClose} />
      <div className="sheet measured-sheet" role="dialog" aria-modal="true" aria-label="從開關插座表加入">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">從開關插座表加入</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <ErrorText message={loadError} />
        {catalog === null && <p className="muted">載入中…</p>}
        {open.length > 0 && (
          <ul className="group">
            {open.map((plan) => (
              <OutletPlanRow key={plan.count.kind} plan={plan} onChange={(setting) => configure(plan.count.kind, setting)} />
            ))}
          </ul>
        )}
        {done.length > 0 && <p className="hint">已經在報價裡：{done.map(({ count }) => countText(count)).join('、')}</p>}
        <div className="measured-sheet__footer">
          <ErrorText message={error} />
          {catalog !== null && open.length === 0 ? (
            <button type="button" className="button button--secondary button--block" onClick={onClose}>
              都加好了，關閉
            </button>
          ) : (
            <button type="button" className="button button--primary button--block" disabled={catalog === null} onClick={apply}>
              {planSummary(picked) || '加入報價'}
            </button>
          )}
        </div>
      </div>
    </>
  )
}

export default OutletItemsSheet
