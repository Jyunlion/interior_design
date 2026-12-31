import { useEffect, useRef, useState } from 'react'
import { casePageApi } from '../../api/casePage.ts'
import { tradeOffer, untradedItems } from '../../lib/changeTrades.ts'
import type { DraftItem } from '../../lib/items.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { openTrades } from '../../lib/selectionTrades.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import TradeIcon from '../TradeIcon.tsx'
import '../../styles/untraded-notice.css'

type RowProps = { item: DraftItem; title: string; scheduled: string[]; onPick: (trade: string) => void }

function UntradedRow({ item, title, scheduled, onPick }: RowProps) {
  const [choosing, setChoosing] = useState(false)
  const { suggested, others } = tradeOffer(item, title, scheduled)
  const name = item.name.trim()
  const shown = [suggested, ...(choosing || !suggested ? others : [])].filter(Boolean)
  return (
    <li className="untraded" role="group" aria-label={`${name}的工種`}>
      <span className="group__title">{name}</span>
      <span className="untraded__picks">
        {shown.map((trade) => (
          <button key={trade} type="button" className="button button--secondary untraded__pick" onClick={() => onPick(trade)}>
            <TradeIcon trade={trade} />
            {trade}
          </button>
        ))}
        {suggested && !choosing && (
          <button type="button" className="button button--quiet" onClick={() => setChoosing(true)}>
            別的工種
          </button>
        )}
      </span>
    </li>
  )
}

type Props = { caseId: number; title: string; drafts: DraftItem[]; onPick: (key: string, trade: string) => void; onSend: () => void }

function UntradedNotice({ caseId, title, drafts, onPick, onSend }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const schedule = useLoaded(`schedule:${caseId}`, async () => {
    const listed = await casePageApi.listCaseSchedule(caseId)
    return Array.isArray(listed) ? listed : []
  })
  const items = untradedItems(drafts)
  const ready = schedule.phase !== 'loading'
  const scheduled = openTrades(schedule.value ?? [])

  useEffect(() => {
    revealMessage(element.current)
  }, [ready])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>{items.length > 0 ? `${items.length} 項還沒選工種，師傅的「施工項目」看不到` : '工種都選好了'}</p>
      {items.length > 0 && (
        <ul className="default-unit-list">
          {ready ? items.map((item) => <UntradedRow key={item.key} item={item} title={title} scheduled={scheduled} onPick={(trade) => onPick(item.key, trade)} />) : <li className="muted">正在查排了哪些工種…</li>}
        </ul>
      )}
      <div className="button-row button-row--split">
        <button type="button" className={items.length > 0 ? 'button button--quiet' : 'button button--secondary'} onClick={onSend}>
          {items.length > 0 ? '照樣送出' : '送出'}
        </button>
      </div>
    </div>
  )
}

export default UntradedNotice
