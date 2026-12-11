import type { CrewWork as CrewWorkData, CrewWorkItem } from '../../api/types.ts'
import { formatQuantity } from '../../lib/format.ts'

type Group = { key: string; title: string; items: CrewWorkItem[] }

function groups(items: CrewWorkItem[]): Group[] {
  const result: Group[] = []
  for (const item of items) {
    const key = String(item.changeOrderNumber)
    let group = result.find((candidate) => candidate.key === key)
    if (!group) {
      const title = item.changeOrderNumber === 0 ? '報價項目' : `變更單 #${item.changeOrderNumber} ${item.changeOrderTitle}`
      group = { key, title, items: [] }
      result.push(group)
    }
    group.items.push(item)
  }
  return result
}

function CrewWork({ trade, work }: { trade: string; work: CrewWorkData }) {
  if (!work.hasConfirmedQuote && work.items.length === 0) {
    return null
  }
  return (
    <section className="card stack crew-work" aria-labelledby="crew-work-title">
      <h2 id="crew-work-title">施工項目</h2>
      {work.items.length === 0 ? (
        <p className="muted">報價裡沒有「{trade}」的項目，要做哪些請 LINE 問設計師。</p>
      ) : (
        groups(work.items).map((group) => (
          <section key={group.key} className="crew-work__group" aria-label={group.title}>
            <h3 className="crew-work__heading">{group.title}</h3>
            <ul className="crew-work__list">
              {group.items.map((item, index) => (
                <li key={index} className="crew-work__item">
                  <span className="crew-work__name">
                    {item.quantityMilli < 0 && <span className="badge badge--warning crew-work__deduction">減項</span>}
                    {item.name}
                  </span>
                  <span className="crew-work__quantity">
                    {formatQuantity(Math.abs(item.quantityMilli))} {item.unit}
                  </span>
                  {item.brandModel && <span className="crew-work__detail">規格：{item.brandModel}</span>}
                  {item.note && <span className="crew-work__detail pre-wrap">{item.note}</span>}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <p className="hint">依業主確認的報價與已同意的變更單整理；數量有疑問請先問設計師再施作。</p>
    </section>
  )
}

export default CrewWork
