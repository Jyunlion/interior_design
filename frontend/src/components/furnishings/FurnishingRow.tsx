import { useState } from 'react'
import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import type { Furnishing } from '../../api/types.ts'
import { clientItemsAnchor, materialOrderCasePath, selectionOrdersAnchor } from '../../lib/casePlaces.ts'
import { parseMoney } from '../../lib/format.ts'
import { addStylePath, optionsPath, overBudgetLines, priceParts, stateText } from '../../lib/furnishings.ts'
import { furnitureSize } from '../../lib/furnitureShape.ts'
import { kelvinText } from '../../lib/lights.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import type { RowEditors } from '../../lib/useRowEditors.ts'
import MoneyField from '../MoneyField.tsx'
import FurniturePicture from './FurniturePicture.tsx'
import RowEditor from '../RowEditor.tsx'
import Segmented from '../Segmented.tsx'

const buyers = [
  { value: false, label: '我買' },
  { value: true, label: '業主自己買' },
]

const openedHere = { opened: true }

function detailText({ spec, size, light }: Furnishing): string {
  const lighting = light ? [light.model, light.watts ? `${light.watts}W` : '', kelvinText(light.kelvin ?? null)].filter(Boolean).join(' ') : ''
  return [spec, size, lighting].filter(Boolean).join('・')
}

type Actions = {
  onBuyer: (clientBuys: boolean) => Promise<boolean>
  onBudget: (budget: number) => Promise<boolean>
  onArrived: () => void
  onDrop: () => void
}

type EditorProps = Actions & { caseId: number; item: Furnishing; onClose: () => void }

function BudgetForm({ item, onBudget, onClose }: Pick<EditorProps, 'item' | 'onBudget' | 'onClose'>) {
  const opened = item.budget > 0 ? String(item.budget) : ''
  const [budget, setBudget] = useState(opened)
  const [error, setError] = useState('')

  async function save(): Promise<boolean> {
    const amount = budget.trim() === '' ? 0 : parseMoney(budget)
    if (amount === null || amount < 0) {
      setError('預算請填整數金額')
      return false
    }
    setError('')
    return onBudget(amount)
  }

  const { form, submit } = useKeepTyping({ value: budget, saved: opened, what: `${item.name}的預算`, save, undo: () => onBudget(item.budget) })
  return (
    <form
      ref={form}
      className="furnishing-budget"
      aria-label={`${item.name}的預算`}
      onSubmit={(event) => {
        void submit(event).then((saved) => saved && onClose())
      }}
    >
      <MoneyField label="預算" value={budget} onChange={setBudget} aria-invalid={error !== ''}>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </MoneyField>
      <button type="submit" className="button button--secondary">
        儲存
      </button>
    </form>
  )
}

function Editor({ caseId, item, onBuyer, onBudget, onArrived, onDrop, onClose }: EditorProps) {
  const { state, clientBuys, selectionId, orderId, itemId, name } = item
  const ordered = state === 'ordered' || state === 'arrived'
  const unlinkedOrder = Boolean(orderId) && !selectionId
  const styled = selectionId ? (
    <Link className="button button--secondary" to={optionsPath(caseId, selectionId)} state={openedHere}>
      {state === 'again' ? '再找款式' : '看款式'}
    </Link>
  ) : (
    !unlinkedOrder &&
    !(state === 'bought' || state === 'delivered' || state === 'kept') && (
      <Link className="button button--primary" to={addStylePath(caseId, item)} state={openedHere}>
        加款式給業主選
      </Link>
    )
  )
  return (
    <div className="furnishing-editor stack">
      {!ordered && state !== 'crew' && state !== 'bought' && state !== 'delivered' && state !== 'kept' && (
        <>
          <Segmented label={`${name}誰買`} choices={buyers} value={clientBuys} onChoose={(chosen) => chosen !== clientBuys && void onBuyer(chosen)} />
          <BudgetForm key={item.budget} item={item} onBudget={onBudget} onClose={onClose} />
        </>
      )}
      <div className="button-row">
        {state === 'ordered' && (
          <button type="button" className="button button--primary" onClick={onArrived}>
            到了
          </button>
        )}
        {state === 'to_order' && (
          <Link className="button button--primary" to={`/cases/${caseId}?tab=selections#${selectionOrdersAnchor}`}>
            去下訂
          </Link>
        )}
        {styled}
        {ordered && (
          <Link className="button button--secondary" to={materialOrderCasePath(caseId)}>
            看下訂
          </Link>
        )}
        {Boolean(itemId) && (
          <Link className="button button--secondary" to={`/cases/${caseId}?tab=selections#${clientItemsAnchor}`}>
            看自備品
          </Link>
        )}
        {state === 'idea' && (
          <button type="button" className="button button--danger-text" onClick={onDrop}>
            不買了
          </button>
        )}
      </div>
    </div>
  )
}

type Props = Omit<EditorProps, 'onClose'> & { rowKey: string; rows: RowEditors; archived: boolean }

function FurnishingRow({ rowKey, rows, archived, ...editor }: Props) {
  const { item } = editor
  const status = stateText(item)
  const detail = detailText(item)
  const quantity = item.quantity || item.light?.quantity || 1
  const open = rows.isOpen(rowKey)
  return (
    <li id={`furnishing-${rowKey}`} className="furnishing">
      <button type="button" className="furnishing__line" aria-expanded={archived ? undefined : open} disabled={archived} onClick={() => rows.toggle(rowKey)}>
        {item.photoId ? <img className="furnishing__photo" src={thumbUrl(photoUrl(item.photoId))} alt="" loading="lazy" decoding="async" /> : <FurniturePicture name={item.name} size={furnitureSize(item)} />}
        <span className="group__main">
          <span className="furnishing__head">
            <span className="group__title">
              {item.name}
              {quantity > 1 && ` ×${quantity}`}
            </span>
            <span className={`furnishing__buyer${item.clientBuys ? ' furnishing__buyer--client' : ''}`}>{item.clientBuys ? '業主買' : '我買'}</span>
          </span>
          {detail && <span className="furnishing__spec">{detail}</span>}
          <span className="furnishing__price">
            {priceParts(item).map((part) => (
              <span key={part}>{part}</span>
            ))}
          </span>
          {overBudgetLines(item).map((line) => (
            <span key={line} className="text-warning">
              {line}
            </span>
          ))}
          <span className={`furnishing__state furnishing__state--${status.tone}`}>{status.text}</span>
        </span>
      </button>
      <RowEditor rows={rows} row={rowKey}>
        <Editor {...editor} onClose={() => rows.close(rowKey)} />
      </RowEditor>
    </li>
  )
}

export default FurnishingRow
