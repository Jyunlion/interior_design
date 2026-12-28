import { useRef, useState } from 'react'
import type { ArrangementInput, CaseMoveInArrangement } from '../../api/types.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'

const maxName = 30
const maxDays = 180
const usualDays = '7'

type Props = {
  arrangement?: CaseMoveInArrangement
  onSave: (input: ArrangementInput) => Promise<boolean>
  onDelete?: () => Promise<unknown>
  onClose: () => void
}

type Typed = { name: string; days: string }

function ArrangementForm({ arrangement, onSave, onDelete, onClose }: Props) {
  const own = !arrangement || Boolean(arrangement.own)
  const [opened] = useState<Typed>(() => ({ name: arrangement?.name ?? '', days: arrangement ? String(arrangement.daysBefore ?? '') : usualDays }))
  const [typed, setTyped] = useState(opened)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  const inputOf = ({ name, days }: Typed, hidden = false): ArrangementInput => ({ name, daysBefore: days === '' ? null : Number(days), hidden })

  async function store(input: ArrangementInput): Promise<boolean> {
    setBusy(true)
    const saved = await onSave(input)
    setBusy(false)
    return saved
  }

  const save = useUnsavedEdit({
    dirty: differs(typed, opened),
    what: typed.name.trim() || '新的一件',
    save: () => store(inputOf(typed)),
    undo: arrangement ? () => onSave(inputOf(opened)) : undefined,
    element: form,
  })

  if (deleting && onDelete) {
    return <DeleteConfirm label={`「${opened.name}」`} consequence="業主的進度頁也會拿掉這一件。" onDelete={onDelete} onCancel={() => setDeleting(false)} />
  }
  return (
    <form
      ref={form}
      className="stack move-in-form"
      aria-label={arrangement ? `改${arrangement.name}` : '加一件要業主辦的事'}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {own && (
        <label className="field">
          <span>要業主辦的事</span>
          <input className="input" required value={typed.name} maxLength={maxName} placeholder="例：申請停車位、換門鎖" onChange={(event) => setTyped({ ...typed, name: event.target.value })} />
        </label>
      )}
      <label className="field">
        <span>搬家前幾天辦好</span>
        <input className="input" type="number" inputMode="numeric" min={0} max={maxDays} step={1} required={own} value={typed.days} onChange={(event) => setTyped({ ...typed, days: event.target.value })} />
      </label>
      {!own && <p className="hint">留空就照建議：{arrangement.suggested} 天前。</p>}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {arrangement ? '儲存' : '加入'}
        </button>
      </div>
      {!own && (
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void store(inputOf(opened, true))}>
          這案不用辦這件
        </button>
      )}
      {onDelete && (
        <button type="button" className="button button--danger-text button--small" disabled={busy} onClick={() => setDeleting(true)}>
          刪除這一件
        </button>
      )}
    </form>
  )
}

export default ArrangementForm
