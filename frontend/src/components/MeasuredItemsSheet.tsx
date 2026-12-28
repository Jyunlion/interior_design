import { useEffect, useMemo, useState } from 'react'
import type { CatalogItem, Measurement } from '../api/types.ts'
import { formatMoney } from '../lib/format.ts'
import type { DraftItem } from '../lib/items.ts'
import { applyPlans, countPlans, countText, groupWorks, matchesWork, measuredWorks, planWork, type LineMode, type MeasuredWork, type WorkSetting } from '../lib/measuredLines.ts'
import ErrorText from './ErrorText.tsx'
import MeasuredWorkRow from './MeasuredWorkRow.tsx'
import SpaceChips from './SpaceChips.tsx'
import { catalogApi } from '../api/catalog.ts'

type Props = {
  spaces: Measurement[]
  items: DraftItem[]
  onApply: (items: DraftItem[], summary: string) => void
  onClose: () => void
}

const modeLabels: Record<LineMode, string> = { total: '每項合計一筆', perRoom: '每個空間一筆' }

function priceText(work: MeasuredWork): string {
  const price = work.catalogItem?.unitPrice ?? 0
  return price > 0 ? `${formatMoney(price)}／${work.unit}` : ''
}

function MeasuredItemsSheet({ spaces, items, onApply, onClose }: Props) {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [picked, setPicked] = useState<number[]>(() => spaces.map((_, index) => index))
  const [mode, setMode] = useState<LineMode>('total')
  const [query, setQuery] = useState('')
  const [settings, setSettings] = useState<Record<string, WorkSetting>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    catalogApi
      .listCatalog('')
      .then(setCatalog)
      .catch(() => {
        setCatalog([])
        setLoadError('項目庫載入失敗，加入的項目不會帶單價。關閉後重開可以再試一次。')
      })
  }, [])

  const works = useMemo(() => (catalog ? measuredWorks(catalog) : []), [catalog])
  const pickedSpaces = picked.map((index) => spaces[index])
  const plans = works.filter((work) => settings[work.key]).map((work) => planWork(work, settings[work.key], pickedSpaces, spaces, mode, items))
  const groups = groupWorks(works.filter((work) => settings[work.key] || matchesWork(work, query)))
  const summary = countText(countPlans(plans))

  function configure(work: MeasuredWork, setting: WorkSetting | null) {
    setError('')
    setSettings((current) => {
      const rest = { ...current }
      delete rest[work.key]
      return setting ? { ...rest, [work.key]: setting } : rest
    })
  }

  function apply() {
    if (pickedSpaces.length === 0 && plans.every((plan) => !settings[plan.work.key].rooms)) {
      setError('先選空間')
      return
    }
    if (plans.length === 0) {
      setError('先勾選要報價的項目')
      return
    }
    const problem = plans.find((plan) => plan.problem)?.problem
    if (problem) {
      setError(problem)
      return
    }
    if (!summary) {
      setError('勾選的項目都選了「不加」')
      return
    }
    onApply(applyPlans(items, plans), summary)
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉丈量帶入" onClick={onClose} />
      <div className="sheet measured-sheet" role="dialog" aria-modal="true" aria-label="從丈量加入項目">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">從丈量加入項目</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <SpaceChips
          spaces={spaces}
          picked={picked}
          onChange={(next) => {
            setPicked(next)
            setError('')
          }}
        />
        {spaces.length > 1 && (
          <div className="segmented measured-sheet__mode" role="group" aria-label="項目怎麼列">
            {(['total', 'perRoom'] as const).map((option) => (
              <button
                key={option}
                type="button"
                className={`segmented__option${mode === option ? ' segmented__option--active' : ''}`}
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
              >
                {modeLabels[option]}
              </button>
            ))}
          </div>
        )}
        <input className="input" type="search" aria-label="搜尋項目" placeholder="搜尋工種、項目、品牌" value={query} onChange={(event) => setQuery(event.target.value)} />
        <ErrorText message={loadError} />
        {catalog === null && <p className="muted">載入中…</p>}
        {catalog !== null && groups.length === 0 && <p className="empty">{`找不到「${query.trim()}」。以坪、m² 計價的項目，和踢腳板、線板才會列在這裡。`}</p>}
        {groups.map((group) => (
          <section key={group.label} className="measured-sheet__group" aria-label={group.label}>
            <h3 className="measured-sheet__heading">{group.label}</h3>
            <ul className="group">
              {group.works.map((work) => (
                <MeasuredWorkRow
                  key={work.key}
                  work={work}
                  spaces={spaces}
                  price={priceText(work)}
                  mode={mode}
                  setting={settings[work.key] ?? null}
                  plan={plans.find((plan) => plan.work.key === work.key) ?? null}
                  onChange={(setting) => configure(work, setting)}
                />
              ))}
            </ul>
          </section>
        ))}
        <div className="measured-sheet__footer">
          <ErrorText message={error} />
          <button type="button" className="button button--primary button--block" onClick={apply}>
            {summary || '加入報價'}
          </button>
        </div>
      </div>
    </>
  )
}

export default MeasuredItemsSheet
