import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { CrewContact } from '../api/types.ts'
import { contactForPayee } from '../lib/crews.ts'
import ErrorText from './ErrorText.tsx'

type Props = {
  payee: string
  trades: string[]
  contacts: CrewContact[] | null
}

function PayeeContactLink({ payee, trades, contacts }: Props) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const contact = contacts ? contactForPayee(contacts, payee) : undefined

  async function addToDirectory() {
    setBusy(true)
    try {
      const created = await api.createCrewContact({ name: payee.trim(), trades, phone: '', lineId: '', note: '', aliases: [] })
      navigate(`/crews/${created.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (contact) {
    return (
      <Link className="payee-contact-link" to={`/crews/${contact.id}`} aria-label={`看${contact.name}的通訊錄`}>
        <strong>{payee}</strong>
        {contact.name !== payee.trim() && <span className="muted">（{contact.name}）</span>} ›
      </Link>
    )
  }
  return (
    <span className="stack">
      <span className="row">
        <strong>{payee}</strong>
        {contacts && (
          <button type="button" className="button button--quiet button--small" disabled={busy} onClick={addToDirectory}>
            加入通訊錄
          </button>
        )}
      </span>
      <ErrorText message={error} />
    </span>
  )
}

export default PayeeContactLink
