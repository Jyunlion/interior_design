import type { CrewUnfinishedItem } from '../api/types.ts'
import { placedName } from '../lib/itemSpaces.ts'

type Props = { items: CrewUnfinishedItem[]; title: string; onResolve?: (key: string) => void }

function UnfinishedWork({ items, title, onResolve }: Props) {
  if (items.length === 0) {
    return null
  }
  return (
    <section className="notice notice--warning unfinished-work" aria-label={title}>
      <strong>
        {title}：{items.length} 項未完成
      </strong>
      <ul className="unfinished-work__list">
        {items.map((item) => (
          <li key={item.key} className={onResolve ? 'unfinished-work__item' : undefined}>
            <span>
              {placedName(item)}
              {item.changeOrderNumber > 0 && <span className="muted">（變更單 #{item.changeOrderNumber}）</span>}
            </span>
            {onResolve && (
              <button type="button" className="button button--quiet button--small" onClick={() => onResolve(item.key)} aria-label={`${placedName(item)}改為已完成`}>
                改為已完成
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default UnfinishedWork
