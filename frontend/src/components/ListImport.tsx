import { type ReactNode, useState } from 'react'
import { groupBySpace } from '../lib/clientList.ts'

type Props<T> = {
  name: string
  openLabel?: string
  hint: string
  suggestions: T[]
  keyOf: (suggestion: T) => string
  line: (suggestion: T) => ReactNode
  onAdd: (picked: T[], left: T[]) => Promise<boolean>
  onClose?: () => void
  inset?: boolean
}

function ListImport<T extends { space: string }>({ name, openLabel, hint, suggestions, keyOf, line, onAdd, onClose, inset = false }: Props<T>) {
  const [open, setOpen] = useState(!openLabel)
  const [left, setLeft] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const picked = suggestions.filter((suggestion) => !left.includes(keyOf(suggestion)))

  function close() {
    setOpen(!openLabel)
    onClose?.()
  }

  async function add() {
    setBusy(true)
    if (await onAdd(picked, suggestions.filter((suggestion) => !picked.includes(suggestion)))) {
      close()
    }
    setBusy(false)
  }

  if (suggestions.length === 0) {
    return null
  }
  if (!open) {
    return (
      <button type="button" className="button button--secondary" onClick={() => setOpen(true)}>
        {openLabel}（{suggestions.length} 項）
      </button>
    )
  }
  return (
    <section className={inset ? 'stack need-import--inset' : 'card stack'} aria-label={name}>
      <p className="hint">{hint}</p>
      {groupBySpace(suggestions).map((group) => (
        <fieldset key={group.space} className="need-import">
          <legend>{group.space}</legend>
          {group.lines.map((suggestion) => {
            const key = keyOf(suggestion)
            return (
              <label key={key} className="checkbox">
                <input
                  type="checkbox"
                  checked={!left.includes(key)}
                  onChange={() => setLeft((current) => (current.includes(key) ? current.filter((other) => other !== key) : [...current, key]))}
                />
                <span>{line(suggestion)}</span>
              </label>
            )
          })}
        </fieldset>
      ))}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={close}>
          先不帶入
        </button>
        <button type="button" className="button button--primary" disabled={busy || picked.length === 0} onClick={() => void add()}>
          加入 {picked.length} 項
        </button>
      </div>
    </section>
  )
}

export default ListImport
