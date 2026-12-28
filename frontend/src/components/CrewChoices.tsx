import type { CrewContact } from '../api/types.ts'
import { crewsForTrade } from '../lib/crewPrices.ts'
import CrewGlance from './crews/CrewGlance.tsx'
import NewCrewContact from './NewCrewContact.tsx'

type Props = { contacts: CrewContact[]; trade: string; asked: number[]; chosen: number[]; onChange: (chosen: number[]) => void; onAdded: (contact: CrewContact) => void }

function CrewChoices({ contacts, trade, asked, chosen, onChange, onAdded }: Props) {
  const { matching, others } = crewsForTrade(contacts.filter((contact) => !asked.includes(contact.id)), trade)

  function choice(contact: CrewContact) {
    const checked = chosen.includes(contact.id)
    return (
      <label key={contact.id} className="checkbox">
        <input type="checkbox" checked={checked} onChange={() => onChange(checked ? chosen.filter((id) => id !== contact.id) : [...chosen, contact.id])} />
        <span>
          {contact.name}
          {contact.trades.length > 0 && <span className="muted">　{contact.trades.join('、')}</span>}
          <CrewGlance track={contact.track} />
        </span>
      </label>
    )
  }

  const add = (
    <NewCrewContact
      trade={trade}
      onAdded={(contact) => {
        onAdded(contact)
        onChange([...chosen, contact.id])
      }}
    />
  )

  if (matching.length + others.length === 0) {
    return (
      <div className="stack">
        <p className="notice">通訊錄沒有{asked.length > 0 ? '其他' : ''}師傅可以問。</p>
        {add}
      </div>
    )
  }
  return (
    <div className="stack">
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
      {add}
    </div>
  )
}

export default CrewChoices
