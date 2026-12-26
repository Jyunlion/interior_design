import { useState } from 'react'
import type { CrewPayeeSuggestion } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import { crewsApi } from '../../api/crews.ts'
import { errorMessage } from '../../api/request.ts'

type Props = {
  contactId: number
  name: string
  suggestions: CrewPayeeSuggestion[]
  onChanged: () => void
}

function CrewAliasSuggestions({ contactId, name, suggestions, onChanged }: Props) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function addAlias(payee: string) {
    setBusy(payee)
    try {
      await crewsApi.addCrewAlias(contactId, payee)
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy('')
    }
  }

  if (suggestions.length === 0) {
    return null
  }
  return (
    <section className="card stack" aria-label="可能是他的付款對象">
      <p>
        支出裡有這些付款對象可能是{name}：{suggestions.map((suggestion) => `${suggestion.payee}（${suggestion.count} 筆）`).join('、')}
      </p>
      <p className="hint">設為別名後，這些支出會算進他的付款紀錄和對帳單。</p>
      <ErrorText message={error} />
      <ul className="group">
        {suggestions.map((suggestion) => (
          <li key={suggestion.payee} className="group__item row">
            <span className="group__main">
              <span className="group__title">{suggestion.payee}</span>
              <span className="muted">{[`${suggestion.count} 筆`, suggestion.trades.join('、')].filter(Boolean).join('・')}</span>
            </span>
            <button
              type="button"
              className="button button--secondary button--small"
              disabled={busy !== ''}
              aria-label={`把「${suggestion.payee}」設為別名`}
              onClick={() => addAlias(suggestion.payee)}
            >
              設為別名
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default CrewAliasSuggestions
