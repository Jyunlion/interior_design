import { useState } from 'react'
import type { WrapUpItem } from '../../lib/wrapUp.ts'

type Props = { items: WrapUpItem[]; onWaive: (keys: string[]) => void }

function WaiveDeliveries({ items, onWaive }: Props) {
  const [open, setOpen] = useState(false)
  const [left, setLeft] = useState<string[]>([])
  const picked = items.filter(({ key }) => !left.includes(key))

  if (items.length < 2) {
    return null
  }
  if (!open) {
    return (
      <li className="wrap-row">
        <button type="button" className="button button--quiet" onClick={() => setOpen(true)}>
          {items.length} 筆到貨，勾一勾一次標「不用記支出」
        </button>
      </li>
    )
  }
  return (
    <li className="wrap-row">
      <h3 className="wrap-row__title">哪幾筆不用記支出？</h3>
      <div className="wrap-waive" role="group" aria-label="不用記支出的到貨">
        {items.map(({ key, title, detail }) => (
          <label key={key} className="checkbox">
            <input type="checkbox" checked={!left.includes(key)} onChange={() => setLeft(left.includes(key) ? left.filter((other) => other !== key) : [...left, key])} />
            <span>
              {title}
              <span className="muted">{detail}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="wrap-row__actions">
        <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
          取消
        </button>
        <button
          type="button"
          className="button button--primary"
          disabled={picked.length === 0}
          onClick={() => {
            setOpen(false)
            onWaive(picked.map(({ key }) => key))
          }}
        >
          {picked.length} 筆不用記支出
        </button>
      </div>
    </li>
  )
}

export default WaiveDeliveries
