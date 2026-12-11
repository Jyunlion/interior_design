import type { CrewUnfinishedItem } from '../api/types.ts'

type Props = { items: CrewUnfinishedItem[]; title: string }

function UnfinishedWork({ items, title }: Props) {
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
          <li key={item.key}>
            {item.name}
            {item.changeOrderNumber > 0 && <span className="muted">（變更單 #{item.changeOrderNumber}）</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default UnfinishedWork
