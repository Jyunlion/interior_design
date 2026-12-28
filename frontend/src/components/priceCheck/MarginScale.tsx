import type { CSSProperties } from 'react'
import { unbrokenMoney } from '../../lib/format.ts'
import type { MarginStep } from '../../lib/priceCheck.ts'

const across = (percent: number, end: number) => `${Math.min(100, Math.max(0, (percent / end) * 100))}%`

function MarginScale({ steps, target }: { steps: MarginStep[]; target: number }) {
  if (steps.length === 0) {
    return <p className="muted margin-scale__none">這份還沒填成本，算不出報價毛利。</p>
  }
  const [{ margin: original }] = steps
  const lostFrom = ({ atMost, percent }: MarginStep['margin']) => (atMost === original.atMost ? Math.max(0, (original.percent ?? 0) - Math.max(0, percent ?? 0)) : 0)
  const end = Math.max(target, ...steps.map(({ margin }) => margin.percent ?? 0)) * 1.2 || 1
  return (
    <div className="margin-scale" style={{ '--target': across(target, end) } as CSSProperties}>
      <p className="margin-scale__head">
        <span>報價毛利</span>
        <span className="margin-scale__track">{target > 0 && <span className="margin-scale__target">目標 {target}%</span>}</span>
      </p>
      <dl>
        {steps.map(({ label, margin }) => {
          const percent = margin.percent ?? 0
          const below = target > 0 && percent < target
          return (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <span className="margin-scale__track margin-scale__track--bar" aria-hidden="true">
                  <span className="margin-scale__left" style={{ width: across(percent, end) }} />
                  <span className="margin-scale__lost" style={{ width: across(lostFrom(margin), end) }} />
                </span>
                <span className={below ? 'margin-scale__figure text-danger' : 'margin-scale__figure'}>
                  <strong>
                    {margin.atMost && '最多 '}
                    {margin.percent === null ? '—' : `${margin.percent}%`}
                  </strong>
                  {below && <span className="visually-hidden">，低於目標</span>}
                  <span className="muted">{unbrokenMoney(margin.amount)}</span>
                </span>
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

export default MarginScale
