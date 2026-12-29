import { useState } from 'react'
import type { CatalogInput } from '../api/types.ts'
import { parseMoney } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'
import MoneyReading from './MoneyReading.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import SeenBy from './SeenBy.tsx'

type Props = {
  initial?: CatalogInput
  submitLabel: string
  onSubmit: (input: CatalogInput) => Promise<boolean>
  onCancel: () => void
  onDelete?: () => void
  framed?: boolean
}

const emptyInput: CatalogInput = { trade: '', name: '', unit: '式', unitPrice: 0, brandModel: '', unitCost: 0 }

function CatalogItemForm({ initial, submitLabel, onSubmit, onCancel, onDelete, framed = true }: Props) {
  const start = initial ?? emptyInput
  const [input, setInput] = useState<CatalogInput>(start)
  const [price, setPrice] = useState(initial ? String(initial.unitPrice) : '')
  const [cost, setCost] = useState(initial?.unitCost ? String(initial.unitCost) : '')
  const [busy, setBusy] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const set = (patch: Partial<CatalogInput>) => setInput((current) => ({ ...current, ...patch }))
  const parsed = parseMoney(price)
  const unitPrice = parsed !== null && parsed >= 0 ? parsed : null
  const parsedCost = cost.trim() === '' ? 0 : parseMoney(cost)
  const unitCost = parsedCost !== null && parsedCost >= 0 ? parsedCost : null
  const ready = input.name.trim() !== '' && input.unit.trim() !== '' && unitPrice !== null && unitCost !== null

  async function store(): Promise<boolean> {
    if (!ready) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit({ ...input, unitPrice, unitCost })
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: [input, price, cost], what: input.name.trim() || '項目庫的新項目', save: store, undo: initial && (() => onSubmit(initial)) })

  return (
    <form ref={form} className={framed ? 'card stack' : 'stack'} onSubmit={submit}>
      <div className="grid-2">
        <label className="field">
          <span>工種</span>
          <input className="input" placeholder="例：木作" value={input.trade} onChange={(e) => set({ trade: e.target.value })} />
        </label>
        <label className="field">
          <span>單位</span>
          <input className="input" placeholder="例：坪、尺、式" value={input.unit} onChange={(e) => set({ unit: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>項目名稱</span>
        <input className="input" placeholder="例：平釘天花板" value={input.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="field">
        <span>單價（NT$）</span>
        <input className="input" inputMode="numeric" placeholder="例：3800" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      <MoneyReading text={price} explained />
      <label className="field">
        <span>
          成本單價（選填）
          <SeenBy who="me" />
        </span>
        <input className="input" inputMode="numeric" placeholder="工班或材料報價" value={cost} onChange={(e) => setCost(e.target.value)} />
      </label>
      <MoneyReading text={cost} explained />
      <label className="field">
        <span>品牌型號（選填）</span>
        <input className="input" placeholder="例：日本麗仕矽酸鈣板 6mm" value={input.brandModel} onChange={(e) => set({ brandModel: e.target.value })} />
      </label>
      <ErrorText message={price.trim() !== '' && unitPrice === null ? '單價請填 0 以上的整數金額' : unitCost === null ? '成本單價請填 0 以上的整數金額' : ''} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || !ready}>
          {submitLabel}
        </button>
      </div>
      {onDelete &&
        (confirmingDelete ? (
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setConfirmingDelete(false)}>
              不刪了
            </button>
            <button type="button" className="button button--danger" onClick={onDelete}>
              確定刪除
            </button>
          </div>
        ) : (
          <button type="button" className="button button--danger-text button--block" onClick={() => setConfirmingDelete(true)}>
            從項目庫刪除
          </button>
        ))}
    </form>
  )
}

export default CatalogItemForm
