import { useState } from 'react'
import { useLocation } from 'react-router'
import type { StudioCost, StudioCosts } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import MoreRows from '../components/MoreRows.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SeenBy from '../components/SeenBy.tsx'
import SavedLine from '../components/SavedLine.tsx'
import StudioCostForm, { type EditedCost } from '../components/StudioCostForm.tsx'
import StudioCostMonth from '../components/StudioCostMonth.tsx'
import { useRowMenu } from '../components/useRowMenu.tsx'
import { foldRows } from '../lib/foldRows.ts'
import { commonCostsLeft, costDraft, costWhen, hasEnded, isOnce, monthStory, newCostDraft, newOnceDraft, removalConsequence, studioCostAnchor } from '../lib/studioCosts.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useSavedRow } from '../lib/useSavedRow.ts'
import '../styles/studio-costs.css'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'

const shownPurchases = 6

type RowProps = { cost: StudioCost; today: string; anchor: string; savedText: string; opened: boolean; onEdit: () => void; onChanged: (costs: StudioCosts) => void }

function CostRow({ cost, today, anchor, savedText, opened, onEdit, onChanged }: RowProps) {
  const [adjusting, setAdjusting] = useState(opened)
  const once = isOnce(cost)
  const { menu, confirm } = useRowMenu({
    subject: cost.name,
    bare: true,
    remove: { label: `「${cost.name}」`, consequence: removalConsequence(cost), onDelete: async () => onChanged(await reportsApi.deleteStudioCost(cost.id)) },
  })
  return (
    <li id={anchor} className="studio-cost saved-row">
      <SavedLine text={savedText} />
      <div className="card-head">
        <span className="group__title">{cost.name}</span>
        <Money amount={cost.amount} />
      </div>
      <p className="muted">{costWhen(cost, today)}</p>
      <div className="card-foot">
        <button type="button" className="button button--secondary button--small" aria-label={`編輯：${cost.name}`} onClick={onEdit}>
          編輯
        </button>
        {!once && cost.months.length > 0 && (
          <button type="button" className="button button--secondary button--small" aria-expanded={adjusting} aria-label={`某個月不一樣：${cost.name}`} onClick={() => setAdjusting(!adjusting)}>
            某個月不一樣
          </button>
        )}
        {menu}
      </div>
      {confirm}
      {adjusting && !once && (
        <ul className="studio-cost__months">
          {cost.months.map((due) => (
            <li key={due.month}>
              <div className="card-head">
                <span className="group__title">{monthStory(due, today)}</span>
                <Money amount={due.amount} />
              </div>
              <StudioCostMonth costId={cost.id} due={due} today={today} onSaved={onChanged} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function newestFirst(a: StudioCost, b: StudioCost): number {
  return b.months[0].on.localeCompare(a.months[0].on)
}

function StudioCostsPage() {
  const [listed, setListed] = useState<StudioCosts | null>(null)
  const [edited, setEdited] = useState<EditedCost | null>(null)
  const [error, setError] = useState('')
  const [allPurchases, setAllPurchases] = useState(false)
  const linked = Number(useLocation().hash.replace(`#${studioCostAnchor}-`, ''))
  const costs = listed?.costs ?? []
  const savedRow = useSavedRow(studioCostAnchor, edited ? [] : costs.map(({ id }) => id))

  const { changed } = useFreshLoad(
    'studio-costs',
    reportsApi.studioCosts,
    (loaded) => {
      setListed(loaded)
      if (linked > 0) {
        savedRow.mark(linked, '')
      }
    },
    (failure) => setError(errorMessage(failure)),
  )

  function show(next: StudioCosts) {
    changed()
    setListed(next)
  }

  function saved(next: StudioCosts) {
    show(next)
    setEdited(null)
    if (next.savedId) {
      savedRow.mark(next.savedId, '已儲存')
    }
  }

  if (listed && edited) {
    return (
      <main className="page page--with-bar">
        <PageHeader title="工作室開銷" backTo="/money/cash-flow" />
        <StudioCostForm key={edited.cost?.id ?? 'new'} edited={edited} today={listed.today} onSaved={saved} onCancel={() => setEdited(null)} />
      </main>
    )
  }

  const today = listed?.today ?? ''
  const fixed = costs.filter((cost) => !isOnce(cost)).sort((a, b) => Number(hasEnded(a, today)) - Number(hasEnded(b, today)))
  const purchases = costs.filter(isOnce).sort(newestFirst)
  const { first, hidden } = foldRows(purchases, shownPurchases)
  const suggestions = commonCostsLeft(fixed)
  const row = (cost: StudioCost) => (
    <CostRow
      key={cost.id}
      cost={cost}
      today={today}
      anchor={savedRow.anchorOf(cost.id)}
      savedText={savedRow.textOf(cost.id)}
      opened={cost.id === linked}
      onEdit={() => setEdited({ cost, draft: costDraft(cost) })}
      onChanged={show}
    />
  )

  return (
    <main className="page page--with-bar">
      <PageHeader title="工作室開銷" backTo="/money/cash-flow" />
      <ErrorText message={error} />
      {!listed && !error && <p className="muted">載入中…</p>}
      {listed && (
        <div className="stack">
          <p className="hint">
            付款日到了自動從現金流和月報扣掉
            <SeenBy who="me" />
          </p>
          <section className="stack" aria-label="固定開銷">
            <h2 className="section-title">
              固定開銷
              {listed.monthlyTotal > 0 && (
                <span className="muted">
                  平均每月 <Money amount={listed.monthlyTotal} />
                </span>
              )}
            </h2>
            {fixed.length > 0 && <ul className="group">{fixed.map(row)}</ul>}
            {suggestions.length > 0 && (
              <div className="chip-row" role="group" aria-label="常見的固定開銷">
                {suggestions.map((suggested) => (
                  <button key={suggested.name} type="button" className="chip-link" onClick={() => setEdited({ cost: null, draft: newCostDraft(today, suggested) })}>
                    ＋ {suggested.name}
                  </button>
                ))}
              </div>
            )}
          </section>
          {purchases.length > 0 && (
            <section className="stack" aria-label="單次開銷">
              <h2 className="section-title">單次開銷</h2>
              <ul className="group">
                {(allPurchases || purchases.some(({ id }) => id === linked) ? purchases : first).map(row)}
                <MoreRows hidden={hidden} unit="筆" open={allPurchases} onToggle={() => setAllPurchases(!allPurchases)} />
              </ul>
            </section>
          )}
          <ActionBar>
            <button type="button" className="button button--secondary" onClick={() => setEdited({ cost: null, draft: newOnceDraft(today) })}>
              記單次開銷
            </button>
            <button type="button" className="button button--primary" onClick={() => setEdited({ cost: null, draft: newCostDraft(today) })}>
              新增固定開銷
            </button>
          </ActionBar>
        </div>
      )}
    </main>
  )
}

export default StudioCostsPage
