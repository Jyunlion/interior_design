import { useRef, useState } from 'react'
import type { CaseMoveInItem, MoveInItemInput } from '../../api/types.ts'
import { formatDay } from '../../lib/dateText.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'

const maxName = 30

type Props = {
  item?: CaseMoveInItem
  onSave: (input: MoveInItemInput) => Promise<boolean>
  onDelete?: () => Promise<unknown>
  onClose: () => void
}

function MoveInForm({ item, onSave, onDelete, onClose }: Props) {
  const own = !item || Boolean(item.own)
  const [opened] = useState<MoveInItemInput>(() => ({ name: item?.name ?? '', on: item?.fixed ? (item.on ?? '') : '', hidden: Boolean(item?.hidden) }))
  const [input, setInput] = useState(opened)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  async function store(next: MoveInItemInput): Promise<boolean> {
    setBusy(true)
    const saved = await onSave(next)
    setBusy(false)
    return saved
  }

  const save = useUnsavedEdit({
    dirty: differs(input, opened),
    what: input.name.trim() || '新的一項',
    save: () => store(input),
    undo: item ? () => onSave(opened) : undefined,
    element: form,
  })

  if (deleting && onDelete) {
    return <DeleteConfirm label={`「${opened.name}」`} consequence="業主的進度頁也會拿掉這一項。" onDelete={onDelete} onCancel={() => setDeleting(false)} />
  }
  return (
    <form
      ref={form}
      className="stack move-in-form"
      aria-label={item ? `改${item.name}` : '加一項'}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {own && (
        <label className="field">
          <span>要做的事</span>
          <input className="input" required value={input.name} maxLength={maxName} placeholder="例：鋼琴搬運、洗衣機安裝" onChange={(event) => setInput({ ...input, name: event.target.value })} />
        </label>
      )}
      <label className="field">
        <span>大約哪天之後可以</span>
        <input className="input" type="date" value={input.on} onChange={(event) => setInput({ ...input, on: event.target.value })} />
      </label>
      {!own && <p className="hint">{item.estimateOn ? `留空就照排程：${formatDay(item.estimateOn)}` : '留空就照排程，現在還推不出日期。'}</p>}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {item ? '儲存' : '加入'}
        </button>
      </div>
      {item && !own && (
        <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => void store({ ...opened, hidden: true })}>
          這案不用列{item.name}
        </button>
      )}
      {onDelete && (
        <button type="button" className="button button--danger-text button--small" disabled={busy} onClick={() => setDeleting(true)}>
          刪除這一項
        </button>
      )}
    </form>
  )
}

export default MoveInForm
