import { useEffect, useState } from 'react'
import type { CatalogItem } from '../api/types.ts'
import type { DraftItem } from '../lib/items.ts'
import { applyPlans, changesSince, lacksDetail, type ListedForQuote, planProblem, plansFor, planUnpriced, planSummary, type QuoteList, type QuotePlan, type QuoteSetting, type Rounding } from '../lib/listQuote.ts'
import ErrorText from './ErrorText.tsx'
import ListPlanRow from './ListPlanRow.tsx'
import '../styles/list-quote.css'
import { catalogApi } from '../api/catalog.ts'

type Props = {
  list: QuoteList
  listed: ListedForQuote
  items: DraftItem[]
  onApply: (items: DraftItem[], summary: string) => void
  onClose: () => void
}

function ListItemsSheet({ list, listed: { counts, note }, items, onApply, onClose }: Props) {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [settings, setSettings] = useState<Record<string, QuoteSetting>>({})
  const [rounding, setRounding] = useState(list.roundings[0])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    catalogApi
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

  const changed = changesSince(list, items, counts)
  const plans = catalog ? plansFor(list, counts, settings, catalog, items, rounding) : []
  const settled = (plan: QuotePlan) => plan.linked && !lacksDetail(list, plan.target) && !changed.some(({ key }) => key === plan.target?.key)
  const open = plans.filter((plan) => !settled(plan))
  const picked = open.filter((plan) => plan.picked)
  const done = plans.filter(settled)

  function configure(kind: string, setting: QuoteSetting) {
    setError('')
    setSettings((current) => ({ ...current, [kind]: { ...current[kind], ...setting } }))
  }

  function roundTo(next: Rounding) {
    setRounding(next)
    setSettings((current) => Object.fromEntries(Object.entries(current).map(([kind, setting]) => [kind, { ...setting, quantity: undefined }])))
  }

  function apply() {
    const problem = picked.map(planProblem).find(Boolean)
    if (picked.length === 0 || problem) {
      setError(problem || '先勾選要加進報價的項目')
      return
    }
    onApply(applyPlans(list, items, picked), planSummary(picked))
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${list.name}帶入`} onClick={onClose} />
      <div className="sheet measured-sheet" role="dialog" aria-modal="true" aria-label={`從${list.name}加入`}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">從{list.name}加入</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <ErrorText message={loadError} />
        {catalog === null && <p className="muted">載入中…</p>}
        {note && <p className="notice notice--warning">{note}</p>}
        {open.length > 0 && list.roundings.length > 1 && (
          <div className="list-rounding">
            <p className="hint">{list.roundingHint}</p>
            <div className="unit-picks" role="group" aria-label="數量怎麼進位">
              {list.roundings.map((option) => (
                <button key={option.label} type="button" className={`chip-link${option === rounding ? ' chip-link--active' : ''}`} aria-pressed={option === rounding} onClick={() => roundTo(option)}>
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {open.length > 0 && (
          <ul className="group">
            {open.map((plan) => (
              <ListPlanRow key={plan.count.kind} list={list} plan={plan} onChange={(setting) => configure(plan.count.kind, setting)} />
            ))}
          </ul>
        )}
        {picked.some(planUnpriced) && <p className="hint">單價可以加入後再填，送出報價前要填好。</p>}
        {done.length > 0 && <p className="hint">已經在報價裡：{done.map(({ count }) => list.countText(count)).join('、')}</p>}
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

export default ListItemsSheet
