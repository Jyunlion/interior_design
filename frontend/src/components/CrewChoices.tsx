import { Link } from 'react-router'
import type { CrewContact } from '../api/types.ts'
import { crewsForTrade } from '../lib/crewPrices.ts'

type Props = { contacts: CrewContact[]; trade: string; asked: number[]; chosen: number[]; onChange: (chosen: number[]) => void }

function CrewChoices({ contacts, trade, asked, chosen, onChange }: Props) {
  const { matching, others } = crewsForTrade(contacts.filter((contact) => !asked.includes(contact.id)), trade)

  function choice(contact: CrewContact) {
    const checked = chosen.includes(contact.id)
    return (
      <label key={contact.id} className="checkbox">
        <input type="checkbox" checked={checked} onChange={() => onChange(checked ? chosen.filter((id) => id !== contact.id) : [...chosen, contact.id])} />
        <span>
          {contact.name}
          {contact.trades.length > 0 && <span className="muted">　{contact.trades.join('、')}</span>}
        </span>
      </label>
    )
  }

  if (matching.length + others.length === 0) {
    return (
      <p className="notice">
        通訊錄沒有{asked.length > 0 ? '其他' : ''}師傅可以問，先到<Link to="/crews">師傅通訊錄</Link>新增。
      </p>
    )
  }
  return (
    <fieldset className="crew-price-choices">
      <legend>要問哪些師傅</legend>
      {matching.map(choice)}
      {matching.length === 0 && <p className="hint">通訊錄沒有寫「{trade}」的師傅，請從下面選。</p>}
      {others.length > 0 && (
        <details open={matching.length === 0}>
          <summary>其他工種的師傅（{others.length}）</summary>
          {others.map(choice)}
        </details>
      )}
    </fieldset>
  )
}

export default CrewChoices
