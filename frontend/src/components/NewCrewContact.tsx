import { useState } from 'react'
import type { CrewContact } from '../api/types.ts'
import { parseTrades } from '../lib/crews.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import ErrorText from './ErrorText.tsx'
import { crewsApi } from '../api/crews.ts'
import { errorMessage } from '../api/request.ts'

type Props = { trade: string; onAdded: (contact: CrewContact) => void }

function NewCrewContact({ trade, onAdded }: Props) {
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <button type="button" className="button button--secondary button--small" onClick={() => setOpen(true)}>
        新增師傅到通訊錄
      </button>
    )
  }
  return (
    <ContactFields
      trade={trade}
      onAdded={(contact) => {
        setOpen(false)
        onAdded(contact)
      }}
      onCancel={() => setOpen(false)}
    />
  )
}

function ContactFields({ trade, onAdded, onCancel }: Props & { onCancel: () => void }) {
  const [name, setName] = useState('')
  const [trades, setTrades] = useState(trade)
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    if (!name.trim() || busy) {
      return false
    }
    setBusy(true)
    setError('')
    try {
      onAdded(await crewsApi.createCrewContact({ name, trades: parseTrades(trades), phone, lineId: '', note: '', aliases: [] }))
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: [name, trades, phone], what: name.trim() || '新師傅', save: store })

  return (
    <form ref={form} className="card stack" aria-label="新增師傅" onSubmit={submit}>
      <div className="grid-2">
        <label className="field">
          <span>師傅</span>
          <input className="input" autoFocus placeholder="例：阿明" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          <span>工種</span>
          <input className="input" value={trades} onChange={(event) => setTrades(event.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>電話（選填）</span>
        <input className="input" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
      </label>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          不加了
        </button>
        <button type="submit" className="button button--primary button--small" disabled={busy || !name.trim()}>
          加入並選取
        </button>
      </div>
    </form>
  )
}

export default NewCrewContact
