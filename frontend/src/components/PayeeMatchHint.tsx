import { useState } from 'react'
import type { CrewContact } from '../api/types.ts'
import { payeeContactMatch } from '../lib/crews.ts'
import ErrorText from './ErrorText.tsx'
import { crewsApi } from '../api/crews.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  contacts: CrewContact[]
  payee: string
  onUseName: (name: string) => void
  onAliasAdded: (contact: CrewContact) => void
}

function PayeeMatchHint({ contacts, payee, onUseName, onAliasAdded }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const match = payeeContactMatch(contacts, payee)

  async function addAlias(contactId: number, alias: string) {
    setBusy(true)
    try {
      onAliasAdded(await crewsApi.addCrewAlias(contactId, alias))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (!match) {
    return null
  }
  const { contact } = match
  return (
    <div className="notice stack" role="status">
      <p>是不是{contact.name}？</p>
      <div className="button-row">
        <button type="button" className="button button--secondary button--small" onClick={() => onUseName(contact.name)}>
          改成{contact.name}
        </button>
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => addAlias(contact.id, match.payee)}>
          把「{match.payee}」設為{contact.name}的別名
        </button>
      </div>
      <ErrorText message={error} />
    </div>
  )
}

export default PayeeMatchHint
