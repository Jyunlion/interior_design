import { useState, type Ref } from 'react'
import SeenBy from '../SeenBy.tsx'

type Props = { inputRef: Ref<HTMLInputElement>; title: string; reason: string; onTitle: (title: string) => void; onReason: (reason: string) => void }

function ChangeReason({ inputRef, title, reason, onTitle, onReason }: Props) {
  const [explaining, setExplaining] = useState(false)
  return (
    <>
      <label className="field">
        <span className="row">
          為什麼要改 <SeenBy who="client" />
        </span>
        <input ref={inputRef} className="input" value={title} placeholder="例：拆除後發現給水管老舊" onChange={(event) => onTitle(event.target.value)} />
      </label>
      {explaining || reason !== '' ? (
        <label className="field">
          <span>補充說明</span>
          <textarea className="input change-reason" rows={2} autoFocus={explaining} value={reason} onFocus={() => setExplaining(true)} onChange={(event) => onReason(event.target.value)} />
        </label>
      ) : (
        <button type="button" className="chip-link chip-field__other change-start__more" onClick={() => setExplaining(true)}>
          ＋ 補充說明
        </button>
      )}
    </>
  )
}

export default ChangeReason
