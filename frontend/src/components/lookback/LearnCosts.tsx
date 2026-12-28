import { useState } from 'react'
import { caseLookbackApi, type CaseLookback, type CostChange, type LookbackTrade } from '../../api/caseLookback.ts'
import { gapPercent, refusalText } from '../../lib/caseLookback.ts'
import { tradeName } from '../../lib/caseProfit.ts'
import { formatNearDate, unbrokenMoney } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = { caseId: number; trade: LookbackTrade; sample: boolean; onChanged: (lookback: CaseLookback) => void }

function ItemName({ change: { name, brandModel, unit, from, caseCost }, compared = false }: { change: CostChange; compared?: boolean }) {
  return (
    <span>
      {[name, brandModel].filter(Boolean).join(' ')}
      <span className="muted cost-change__unit">
        每{unit}
        {compared && from !== caseCost && `，這案報 ${unbrokenMoney(caseCost)}`}
      </span>
    </span>
  )
}

function OldToNew({ change }: { change: CostChange }) {
  return (
    <span className="cost-change__figures">
      <span className="muted">{change.from > 0 ? unbrokenMoney(change.from) : '沒填'}</span>
      <span aria-hidden="true"> → </span>
      <span className="visually-hidden">改成</span>
      <strong>{unbrokenMoney(change.to)}</strong>
    </span>
  )
}

function Learned({ caseId, trade, onChanged }: Omit<Props, 'sample'>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const learned = trade.learned
  if (!learned) {
    return null
  }

  async function undo() {
    setBusy(true)
    setError('')
    try {
      onChanged(await caseLookbackApi.unlearn(caseId, { trade: trade.trade }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <div className="notice notice--action notice--done" role="status">
        <span>
          ✓ {formatNearDate(learned.on)} 已更新項目庫 {learned.items.length} 項成本
        </span>
        <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`復原：${tradeName(trade.trade)}的成本`} onClick={() => void undo()}>
          復原
        </button>
      </div>
      <ErrorText message={error} />
      <ul className="cost-changes">
        {learned.items.map((change) => (
          <li key={change.id} className="cost-change">
            <ItemName change={change} />
            <OldToNew change={change} />
          </li>
        ))}
      </ul>
    </>
  )
}

function Preview({ caseId, trade, onChanged, onClose }: Omit<Props, 'sample'> & { onClose: () => void }) {
  const [left, setLeft] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosen = trade.changes.filter(({ id }) => !left.includes(id))

  async function update() {
    if (chosen.length === 0) {
      setError('至少選一項，或按「先不改」')
      return
    }
    setBusy(true)
    setError('')
    try {
      onChanged(await caseLookbackApi.learn(caseId, { trade: trade.trade, items: chosen }))
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <p className="hint">分不出是哪一項多花，所以每項都照這案報的成本加 {gapPercent(trade)}%，滿千元的四捨五入到十元。只改項目庫的成本，售價和報過的報價都不變。</p>
      <ul className="cost-changes">
        {trade.changes.map((change) => (
          <li key={change.id}>
            <label className="cost-change cost-change--choice">
              <input type="checkbox" checked={!left.includes(change.id)} onChange={(e) => setLeft(e.target.checked ? left.filter((id) => id !== change.id) : [...left, change.id])} />
              <ItemName change={change} compared />
              <OldToNew change={change} />
            </label>
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--quiet" disabled={busy} onClick={onClose}>
          先不改
        </button>
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void update()}>
          更新 {chosen.length} 項成本
        </button>
      </div>
    </>
  )
}

function LearnCosts({ caseId, trade, sample, onChanged }: Props) {
  const [open, setOpen] = useState(false)
  const name = tradeName(trade.trade)
  const offered = !trade.learned && trade.refusal === ''

  function showChanged(lookback: CaseLookback) {
    setOpen(false)
    onChanged(lookback)
  }

  return (
    <li className="teach">
      <div className="teach__head">
        <h3>{name}</h3>
        <span className="text-danger">這次多花 {gapPercent(trade)}%</span>
      </div>
      {trade.learned && <Learned caseId={caseId} trade={trade} onChanged={onChanged} />}
      {!trade.learned && trade.refusal !== '' && <p className="muted">{refusalText(trade)}</p>}
      {offered && sample && <p className="muted">真的案子做完，可以在這裡把 {trade.changes.length} 項的成本更新進項目庫。範例不會改到你的項目庫。</p>}
      {offered && !sample && !open && (
        <button type="button" className="button button--secondary button--block" aria-label={`看 ${trade.changes.length} 項成本要改成多少：${name}`} onClick={() => setOpen(true)}>
          看 {trade.changes.length} 項成本要改成多少
        </button>
      )}
      {offered && !sample && open && <Preview caseId={caseId} trade={trade} onChanged={showChanged} onClose={() => setOpen(false)} />}
    </li>
  )
}

export default LearnCosts
