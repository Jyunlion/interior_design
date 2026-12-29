import SeenBy from './SeenBy.tsx'

type Notes = { note: string; source: string }

type Props = {
  notes: Notes
  onChange: (notes: Notes) => void
}

function InspirationNoteFields({ notes, onChange }: Props) {
  return (
    <>
      <label className="field">
        <span>
          備註（選填）
          <SeenBy who="me" />
        </span>
        <textarea className="input" rows={2} maxLength={300} placeholder="例：電視牆收邊" value={notes.note} onChange={(event) => onChange({ ...notes, note: event.target.value })} />
      </label>
      <label className="field">
        <span>
          出處（選填）
          <SeenBy who="me" />
        </span>
        <input className="input" maxLength={100} placeholder="例：設計師或網站名稱" value={notes.source} onChange={(event) => onChange({ ...notes, source: event.target.value })} />
      </label>
      <p className="hint">標籤、備註和出處，業主都看不到。</p>
    </>
  )
}

export default InspirationNoteFields
