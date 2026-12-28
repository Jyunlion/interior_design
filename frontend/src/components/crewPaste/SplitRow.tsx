import { useId, useState } from 'react'
import type { CrewQuoteRow } from '../../lib/crewQuoteText.ts'

type Props = { row: CrewQuoteRow; name: string; onSplit: (text: string) => void; onClose: () => void }

function SplitRow({ row, name, onSplit, onClose }: Props) {
  const [text, setText] = useState(() => (row.pieces.length > 1 ? row.pieces : [row.source]).join('\n'))
  const hint = useId()
  const count = text.split('\n').filter((line) => line.trim()).length
  return (
    <div className="pasted-split">
      <label className="field">
        <span>一行一項</span>
        <textarea className="input" rows={Math.max(3, count + 1)} value={text} aria-label={`把${name}拆成一行一項`} aria-describedby={hint} onChange={(event) => setText(event.target.value)} />
      </label>
      <p id={hint} className="hint">
        在要分開的地方按換行，漏掉的數量和價錢可以補上。
      </p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          不拆
        </button>
        <button type="button" className="button button--primary" disabled={count < 2} onClick={() => onSplit(text)}>
          {count < 2 ? '至少要兩行' : `拆成 ${count} 項`}
        </button>
      </div>
    </div>
  )
}

export default SplitRow
