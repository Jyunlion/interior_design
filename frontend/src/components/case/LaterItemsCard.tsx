import { useState } from 'react'
import { Link } from 'react-router'
import { laterItemsApi } from '../../api/laterItems.ts'
import type { Case, LaterItem } from '../../api/types.ts'
import { formatNearDate, formatQuantity } from '../../lib/format.ts'
import { usedPath, usedText, waitingItems } from '../../lib/laterItems.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import Money from '../Money.tsx'
import '../../styles/later-items.css'

function LaterItemsCard({ caseData }: { caseData: Case }) {
  const loaded = useLoaded(`later:${caseData.id}`, () => laterItemsApi.list(caseData.id))
  const [asking, setAsking] = useState('')

  if (loaded.phase === 'failed') {
    return <LoadRetryNotice text={`「之後再做」沒載入：${loaded.error}`} onRetry={loaded.reload} />
  }
  const { items: own = [], earlier = [] } = loaded.value ?? {}
  if (own.length === 0 && earlier.length === 0) {
    return null
  }
  const waiting = waitingItems(own)
  const all = [...waiting, ...earlier.flatMap(({ items }) => items)]
  const total = all.reduce((sum, { amount }) => sum + amount, 0)
  const signed = (caseData.summary?.contractTotal ?? 0) > 0
  const finished = Boolean(caseData.acceptedAt)
  const taxed = all.some(({ taxRate }) => taxRate > 0)

  async function drop(key: string) {
    loaded.set(await laterItemsApi.drop(caseData.id, key))
    setAsking('')
  }

  function row(entry: LaterItem, mine: boolean) {
    const { key, item, amount, used, postponedAt } = entry
    return (
      <li key={key} className={used ? 'later-item later-item--used' : 'later-item'}>
        <div className="later-item__line">
          <span className="group__main">
            <span className="group__title">{item.name}</span>
            <span className="muted">
              {[item.space, `${formatQuantity(item.quantityMilli)} ${item.unit}`, item.brandModel].filter(Boolean).join('・')}
            </span>
            {used ? <Link to={usedPath(used)}>{usedText(entry, caseData.id)}</Link> : <span className="muted">{formatNearDate(postponedAt)} 說的</span>}
          </span>
          <span className="later-item__end">
            <Money amount={amount} />
            {mine && !used && !caseData.archivedAt && asking !== key && (
              <button type="button" className="button button--quiet button--small" aria-label={`不做了：${item.name}`} onClick={() => setAsking(key)}>
                不做了
              </button>
            )}
          </span>
        </div>
        {asking === key && <DeleteConfirm label={`「${item.name}」`} consequence="只會從「之後再做」拿掉，報價不會變。" onDelete={() => drop(key)} onCancel={() => setAsking('')} />}
      </li>
    )
  }

  return (
    <details className="fold-list later-items">
      <summary>
        <h2 className="fold-list__title">之後再做</h2>
        <span className="muted">
          {all.length > 0 ? (
            <>
              {all.length} 項・<Money amount={total} />
              {taxed && '（未稅）'}
            </>
          ) : (
            '都安排好了'
          )}
        </span>
      </summary>
      {own.length > 0 && <ul className="group">{own.map((entry) => row(entry, true))}</ul>}
      {earlier.map(({ caseId, caseName, items }) => (
        <section key={caseId} aria-label={`「${caseName}」那案說之後再做`}>
          <h3 className="later-items__from">
            <Link to={`/cases/${caseId}?tab=quotes`}>「{caseName}」</Link>那案說之後再做
          </h3>
          <ul className="group">{items.map((entry) => row(entry, false))}</ul>
        </section>
      ))}
      <div className="later-items__foot">
        {caseData.archivedAt || finished ? (
          waiting.length > 0 && (
            <Link className="button button--secondary button--block" to={`/cases/new?client=${caseData.id}`}>
              替{caseData.clientName.trim() || '業主'}開新案
            </Link>
          )
        ) : signed ? (
          all.length > 0 && (
            <Link className="button button--secondary button--block" to={`/cases/${caseData.id}/change-orders/new?add=later`}>
              開變更單加進來
            </Link>
          )
        ) : (
          <p className="hint">要放回報價，在報價按「加項目」選「之後再做的」。</p>
        )}
      </div>
    </details>
  )
}

export default LaterItemsCard
