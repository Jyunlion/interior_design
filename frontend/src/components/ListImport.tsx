import { type ReactNode, useState } from 'react'
import { groupBySpace } from '../lib/clientList.ts'
import OpenedForm from './OpenedForm.tsx'
import SheetActionItem from './sheet/SheetActionItem.tsx'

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
  offeredIn?: 'page' | 'menu' | 'bar'
}

function ListImport<T extends { space: string }>({ name, openLabel, hint, suggestions, keyOf, line, onAdd, onClose, inset = false, offeredIn = 'page' }: Props<T>) {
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
    const label = `${openLabel}（${suggestions.length} 項）`
    return offeredIn === 'page' ? (
      <button type="button" className="button button--secondary" onClick={() => setOpen(true)}>
        {label}
      </button>
    ) : (
      <SheetActionItem label={label} order={3} main={offeredIn === 'bar'} onSelect={() => setOpen(true)} />
    )
  }
  const panel = (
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
  return offeredIn === 'page' ? panel : <OpenedForm label={name}>{panel}</OpenedForm>
}

export default ListImport
