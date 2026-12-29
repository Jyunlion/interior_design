import { useState } from 'react'
import type { CrewContactInput } from '../api/types.ts'
import { parseAliases, parseTrades } from '../lib/crews.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import SeenBy from './SeenBy.tsx'

type Props = {
  initial?: CrewContactInput
  submitLabel: string
  onSubmit: (input: CrewContactInput) => Promise<boolean>
  onCancel: () => void
}

function CrewContactForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '')
  const [trades, setTrades] = useState(initial?.trades.join('、') ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? '')
  const [lineId, setLineId] = useState(initial?.lineId ?? '')
  const [note, setNote] = useState(initial?.note ?? '')
  const [aliases, setAliases] = useState(initial?.aliases.join('、') ?? '')
  const [busy, setBusy] = useState(false)

  async function store(): Promise<boolean> {
    if (!name.trim()) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit({ name, trades: parseTrades(trades), phone, lineId, note, aliases: parseAliases(aliases) })
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: [name, trades, phone, lineId, note, aliases], what: name.trim() || '新師傅', save: store })

  return (
    <form className="card stack" ref={form} onSubmit={submit}>
      <div className="grid-2">
        <label className="field">
          <span>師傅</span>
          <input className="input" placeholder="例：阿明" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>工種</span>
          <input className="input" placeholder="例：水電、冷氣" value={trades} onChange={(e) => setTrades(e.target.value)} />
        </label>
      </div>
      <div className="grid-2">
        <label className="field">
          <span>電話</span>
          <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label className="field">
          <span>LINE ID</span>
          <input className="input" autoCapitalize="off" autoCorrect="off" value={lineId} onChange={(e) => setLineId(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>別名（支出付款對象這樣寫也算他的）</span>
        <input className="input" placeholder="例：水電阿明、明哥" value={aliases} onChange={(e) => setAliases(e.target.value)} />
      </label>
      <label className="field">
        <span>
          備註
          <SeenBy who="me" />
        </span>
        <textarea className="input" rows={2} placeholder="例：週日不接、配合過的案子品質好" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export default CrewContactForm
