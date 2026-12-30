import UndoNotice from '../UndoNotice.tsx'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import { withCommonWarranty, type WarrantyItemDraft } from '../../lib/warranty.ts'

type WarrantyItemsEditorProps = {
  items: WarrantyItemDraft[]
  onChange: (items: WarrantyItemDraft[]) => void
}

function WarrantyItemsEditor({ items, onChange }: WarrantyItemsEditorProps) {
  const removal = useUndoableRemoval(items, onChange)

  function update(index: number, patch: Partial<WarrantyItemDraft>) {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  return (
    <div className="stack warranty-items">
      <div className="row">
        <strong>分項保固</strong>
        <button type="button" className="button button--secondary button--small" onClick={() => onChange(withCommonWarranty(items))}>
          帶入常用保固
        </button>
      </div>
      {items.map((item, index) => (
        <div className="warranty-items__row" key={index}>
          <label className="field">
            <span>工種</span>
            <input className="input" value={item.trade} maxLength={20} placeholder="例：防水" onChange={(e) => update(index, { trade: e.target.value })} />
          </label>
          <label className="field">
            <span>月數</span>
            <input className="input" inputMode="numeric" value={item.months} onChange={(e) => update(index, { months: e.target.value })} />
          </label>
          <button
            type="button"
            className="button button--danger-text button--small"
            aria-label={`刪除${item.trade || '這一項'}保固`}
            onClick={() => removal.remove(item, item.trade.trim() && `${item.trade.trim()}保固`)}
          >
            刪除
          </button>
          <label className="field warranty-items__note">
            <span>說明（選填）</span>
            <input className="input" value={item.note} maxLength={100} placeholder="例：浴室、陽台滲漏" onChange={(e) => update(index, { note: e.target.value })} />
          </label>
        </div>
      ))}
      <UndoNotice removal={removal} />
      <button type="button" className="button button--quiet button--small" onClick={() => onChange([...items, { trade: '', months: '', note: '' }])}>
        ＋ 新增一項
      </button>
      {items.length > 0 && <p className="hint">沒列到的工程和到期提醒，都照上面的保固月數。</p>}
    </div>
  )
}

export default WarrantyItemsEditor
