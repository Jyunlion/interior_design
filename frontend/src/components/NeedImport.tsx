import { useState } from 'react'
import type { NeedInput } from '../api/types.ts'
import { groupBySpace } from '../lib/needs.ts'
import NeedPriorityBadge from './NeedPriorityBadge.tsx'

type Props = { suggestions: NeedInput[]; onAdd: (needs: NeedInput[]) => Promise<boolean> }

function NeedImport({ suggestions, onAdd }: Props) {
  const [open, setOpen] = useState(false)
  const [left, setLeft] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const picked = suggestions.filter(({ sourceKey }) => !left.includes(sourceKey))

  async function add() {
    setBusy(true)
    if (await onAdd(picked)) {
      setOpen(false)
    }
    setBusy(false)
  }

  if (suggestions.length === 0) {
    return null
  }
  if (!open) {
    return (
      <button type="button" className="button button--secondary" onClick={() => setOpen(true)}>
        從需求調查帶入（{suggestions.length} 項）
      </button>
    )
  }
  return (
    <section className="card stack" aria-label="從需求調查帶入">
      <p className="hint">業主在需求調查填過的內容。不要的取消勾選，加入後還能改空間和文字。</p>
      {groupBySpace(suggestions).map((group) => (
        <fieldset key={group.space} className="need-import">
          <legend>{group.space}</legend>
          {group.lines.map(({ sourceKey, text, priority }) => (
            <label key={sourceKey} className="checkbox">
              <input
                type="checkbox"
                checked={!left.includes(sourceKey)}
                onChange={() => setLeft((current) => (current.includes(sourceKey) ? current.filter((key) => key !== sourceKey) : [...current, sourceKey]))}
              />
              <span>
                {text} <NeedPriorityBadge priority={priority} />
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
          先不帶入
        </button>
        <button type="button" className="button button--primary" disabled={busy || picked.length === 0} onClick={() => void add()}>
          加入 {picked.length} 項
        </button>
      </div>
    </section>
  )
}

export default NeedImport
