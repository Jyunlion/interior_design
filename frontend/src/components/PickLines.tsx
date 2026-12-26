import { normalizedName } from '../lib/catalogSuggestions.ts'
import { draftAmount, type DraftItem } from '../lib/items.ts'
import Money from './Money.tsx'

type Props = { title: string; lines: DraftItem[]; items: DraftItem[]; picked: string[]; onToggle: (keys: string[], on: boolean) => void }

function sameItem(a: DraftItem, b: DraftItem): boolean {
  return a.trade.trim() === b.trade.trim() && normalizedName(a.name) === normalizedName(b.name)
}

function PickLines({ title, lines, items, picked, onToggle }: Props) {
  const keys = lines.map(({ key }) => key)
  const all = keys.every((key) => picked.includes(key))
  return (
    <section className="measured-sheet__group" aria-label={title}>
      <div className="add-items__group-head">
        <h3 className="measured-sheet__heading">{title}</h3>
        <button type="button" className="button button--quiet button--small" aria-label={`${all ? '全不選' : '全選'}${title}`} onClick={() => onToggle(keys, !all)}>
          {all ? '全不選' : '全選'}
        </button>
      </div>
      <ul className="group">
        {lines.map((line) => (
          <li key={line.key} className="group__item">
            <label className="checkbox add-items__past">
              <input type="checkbox" checked={picked.includes(line.key)} onChange={(event) => onToggle([line.key], event.target.checked)} />
              <span className="group__main">
                <span className="group__title">
                  {line.name}{' '}
                  {items.some((item) => sameItem(item, line)) && <span className="badge">報價已有</span>}
                </span>
                <span className="muted">
                  {line.quantity} {line.unit}
                </span>
              </span>
              <Money amount={draftAmount(line)} />
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default PickLines
