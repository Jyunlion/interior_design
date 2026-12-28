import { useRef, useState } from 'react'
import type { NeedInput } from '../api/types.ts'
import { startsLeftOut } from '../lib/firstWords.ts'
import { maxNeedText, needKinds } from '../lib/needs.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import OpenedForm from './OpenedForm.tsx'
import SheetActionItem from './sheet/SheetActionItem.tsx'
import '../styles/first-words.css'

type Props = { drafts: NeedInput[]; spaces: string[]; offeredIn: 'page' | 'menu'; onAdd: (picked: NeedInput[], left: NeedInput[]) => Promise<boolean> }

type Draft = NeedInput & { picked: boolean }

function DraftRow({ draft, spaces, onChange }: { draft: Draft; spaces: string[]; onChange: (change: Partial<Draft>) => void }) {
  const { text, space, priority, picked, sourceKey } = draft
  const said = sourceKey.slice('case:'.length)
  return (
    <li className="first-word">
      <label className="sheet-check">
        <input type="checkbox" checked={picked} aria-label={`加入：${said}`} onChange={() => onChange({ picked: !picked })} />
      </label>
      <div className="first-word__fields">
        <input className="input" aria-label={`需求：${said}`} maxLength={maxNeedText} value={text} disabled={!picked} onChange={(event) => onChange({ text: event.target.value })} />
        <select className="input" aria-label={`空間：${said}`} value={space} disabled={!picked} onChange={(event) => onChange({ space: event.target.value })}>
          {[...new Set([space, ...spaces])].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <select className="input" aria-label={`重要程度：${said}`} value={priority} disabled={!picked} onChange={(event) => onChange({ priority: needKinds.find(({ key }) => key === event.target.value)?.key ?? priority })}>
          {needKinds.map(({ key, label }) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </li>
  )
}

function DraftForm({ drafts, spaces, onAdd, onClose }: Pick<Props, 'drafts' | 'spaces' | 'onAdd'> & { onClose: () => void }) {
  const [changes, setChanges] = useState<Record<string, Partial<Draft>>>({})
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const rows = drafts.map((draft): Draft => ({ ...draft, picked: !startsLeftOut(draft), ...changes[draft.sourceKey] }))
  const picked = rows.filter((row) => row.picked && row.text.trim() !== '')

  async function add(): Promise<boolean> {
    if (picked.length === 0) {
      return false
    }
    setBusy(true)
    const input = picked.map(({ space, text, priority, sourceKey }) => ({ space, text: text.trim(), priority, sourceKey }))
    const added = await onAdd(input, rows.filter((row) => !picked.includes(row)))
    setBusy(false)
    if (added) {
      onClose()
    }
    return added
  }

  const save = useUnsavedEdit({ dirty: Object.keys(changes).length > 0, what: '新增案件時寫的需求', save: add, element: form })

  return (
    <form
      ref={form}
      className="card stack"
      aria-label="新增案件時寫的需求"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <p className="hint">新增案件時你寫的。改好再加入，加入後傳給業主的連結才看得到。</p>
      <ul className="first-words">
        {rows.map((row) => (
          <DraftRow key={row.sourceKey} draft={row} spaces={spaces} onChange={(change) => setChanges((current) => ({ ...current, [row.sourceKey]: { ...current[row.sourceKey], ...change } }))} />
        ))}
      </ul>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          先不加
        </button>
        <button type="submit" className="button button--primary" disabled={busy || picked.length === 0}>
          加入 {picked.length} 項
        </button>
      </div>
    </form>
  )
}

function FirstWordsDraft({ drafts, spaces, offeredIn, onAdd }: Props) {
  const [open, setOpen] = useState(false)
  if (drafts.length === 0) {
    return null
  }
  if (open) {
    return (
      <OpenedForm label="整理新增案件時寫的">
        <DraftForm drafts={drafts} spaces={spaces} onAdd={onAdd} onClose={() => setOpen(false)} />
      </OpenedForm>
    )
  }
  const label = `新增案件時寫的，整理成需求（${drafts.length} 項）`
  return offeredIn === 'page' ? (
    <button type="button" className="button button--secondary" onClick={() => setOpen(true)}>
      {label}
    </button>
  ) : (
    <SheetActionItem label={label} order={3} onSelect={() => setOpen(true)} />
  )
}

export default FirstWordsDraft
