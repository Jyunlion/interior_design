import type { CrewWork as CrewWorkData, CrewWorkItem } from '../../api/types.ts'
import { formatQuantity } from '../../lib/format.ts'
import { cancelledQuoteItems, crewToDo, crewWorkProgress, type CrewWorkProgress, extraPayText } from '../../lib/crewWork.ts'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import { formatDay } from '../../lib/dateText.ts'

type ChangeOrderGroup = { number: number; title: string; reason: string; approvedOn: string; items: CrewWorkItem[] }

function changeOrderGroups(items: CrewWorkItem[]): ChangeOrderGroup[] {
  const result: ChangeOrderGroup[] = []
  for (const item of items) {
    if (item.changeOrderNumber === 0) {
      continue
    }
    let group = result.find((candidate) => candidate.number === item.changeOrderNumber)
    if (!group) {
      group = { number: item.changeOrderNumber, title: item.changeOrderTitle, reason: item.changeOrderReason, approvedOn: item.approvedOn, items: [] }
      result.push(group)
    }
    group.items.push(item)
  }
  return result.sort((a, b) => b.number - a.number)
}

type WorkListProps = { items: CrewWorkItem[]; cancelled?: Map<string, number>; progress: CrewWorkProgress | null }

function WorkList({ items, cancelled = new Map(), progress }: WorkListProps) {
  return (
    <ul className="crew-work__list">
      {items.map((item) => (
        <li key={item.key} className={`crew-work__item${cancelled.has(item.key) ? ' crew-work__item--cancelled' : ''}`}>
          <span className="crew-work__name">
            {progress?.done.has(item.key) && (
              <span className="crew-work__done" role="img" aria-label="已完成">
                ✓
              </span>
            )}
            {progress?.unfinished.has(item.key) && <span className="badge badge--rejected crew-work__deduction">還沒完成</span>}
            {item.quantityMilli < 0 && <span className="badge badge--warning crew-work__deduction">減項</span>}
            {cancelled.has(item.key) && <span className="badge badge--warning crew-work__deduction">不用做（變更單 #{cancelled.get(item.key)}）</span>}
            {item.space && <span className="badge crew-work__space">{item.space}</span>}
            {item.name}
          </span>
          <span className="crew-work__quantity">
            {formatQuantity(Math.abs(item.quantityMilli))} {item.unit}
          </span>
          {item.extraPay && <span className="crew-work__extra">{item.extraPay === 'open' ? `不在這張發包單，${extraPayText('open')}` : extraPayText(item.extraPay)}</span>}
          {item.brandModel && <span className="crew-work__detail">規格：{item.brandModel}</span>}
          {item.note && <span className="crew-work__detail pre-wrap">{item.note}</span>}
        </li>
      ))}
    </ul>
  )
}

function toDoText(items: CrewWorkItem[]): string {
  const open = items.filter(({ extraPay }) => extraPay === 'open').length
  return `${crewToDo(items).length} 項要做${open > 0 ? `，${open} 項${extraPayText('open')}` : ''}`
}

type Props = { trade: string; work: CrewWorkData; done?: { unfinishedKeys: string[] } }

function CrewWork({ trade, work, done }: Props) {
  if (!work.hasConfirmedQuote && work.items.length === 0) {
    return null
  }
  const changes = changeOrderGroups(work.items)
  const quoteItems = work.items.filter((item) => item.changeOrderNumber === 0)
  const cancelled = cancelledQuoteItems(work.items)
  const progress = done ? crewWorkProgress(work.items, done.unfinishedKeys) : null
  const meta = work.items.length === 0 ? '沒有項目' : (progress?.label ?? toDoText(work.items))
  return (
    <ShareFold icon={<CrewIcon shape="work" />} id="crew-work-title" className="crew-work" title="施工項目" meta={meta}>
      {work.items.length === 0 && <p className="hint">報價裡沒有「{trade}」的項目，要做哪些請 LINE 問設計師。</p>}
      {changes.length > 0 && quoteItems.length > 0 && (
        <p className="notice notice--warning">報價項目與變更單不同時，以變更單為準；有疑問請 LINE 問設計師</p>
      )}
      {changes.length > 0 && (
        <section className="crew-work__changes" aria-labelledby="crew-work-changes-title">
          <h3 id="crew-work-changes-title" className="crew-work__heading">變更單（以此為準）</h3>
          {changes.map((change) => (
            <section key={change.number} className="crew-work__group" aria-label={`變更單 #${change.number} ${change.title}`}>
              <h4 className="crew-work__change-title">
                變更單 #{change.number} {change.title}
              </h4>
              {change.approvedOn && <p className="crew-work__meta">{formatDay(change.approvedOn)} 業主同意</p>}
              {change.reason && <p className="crew-work__meta pre-wrap">{change.reason}</p>}
              <WorkList items={change.items} progress={progress} />
            </section>
          ))}
        </section>
      )}
      {quoteItems.length > 0 && (
        <section className="crew-work__group" aria-label="原報價項目">
          <h3 className="crew-work__heading">原報價項目</h3>
          <WorkList items={quoteItems} cancelled={cancelled} progress={progress} />
        </section>
      )}
      <p className="hint">數量有疑問，請先 LINE 問設計師再施作。</p>
    </ShareFold>
  )
}

export default CrewWork
