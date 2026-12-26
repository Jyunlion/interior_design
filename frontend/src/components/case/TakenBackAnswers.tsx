import type { SelectionTakeBack } from '../../api/types.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { priceDeltaText } from '../../lib/selectionPrice.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

type Props = { takeBacks: SelectionTakeBack[]; titled?: boolean }

function answerText({ answer, answeredBy, spec, priceDelta }: SelectionTakeBack): string {
  if (answer === 'rejected') {
    return `回覆都不喜歡（${spec}）`
  }
  if (answer === 'declined') {
    return `看過「${spec}」，回覆維持原本的`
  }
  const price = priceDeltaText(priceDelta)
  return `${answeredBy ? '確認' : '當面選定'}「${spec}」${price && `（${price}）`}`
}

function TakenBackAnswers({ takeBacks, titled = false }: Props) {
  if (takeBacks.length === 0) {
    return null
  }
  return (
    <ul className="selection-history" aria-label="業主收回過的回覆">
      {takeBacks.map((entry) => (
        <li key={entry.id}>
          <p>
            {titled && <strong>{selectionTitle(entry)} </strong>}
            {entry.answeredBy && `${entry.answeredBy} 於 `}
            {formatNearDateTime(entry.answeredAt)} {answerText(entry)}，{entry.takenBackBy === entry.answeredBy ? '' : `${entry.takenBackBy} 於 `}
            {formatNearDateTime(entry.takenBackAt)} 收回{entry.changeOrderNumber ? `，變更單 #${entry.changeOrderNumber} 草稿已拿掉這一行` : ''}
          </p>
          {entry.clientComment && <p className="pre-wrap">當時留言：{entry.clientComment}</p>}
        </li>
      ))}
    </ul>
  )
}

export default TakenBackAnswers
