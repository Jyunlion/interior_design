import { memo, type FocusEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import type { CatalogInput, CatalogItem } from '../../api/types.ts'
import { catalogDraftOf, type CatalogField, catalogFieldNames, type CatalogProblem, readCatalogDraft } from '../../lib/catalogGrid.ts'
import { catalogRowId } from '../../lib/catalogList.ts'
import { formatNearDate } from '../../lib/format.ts'
import { gridAction } from '../../lib/gridKeys.ts'
import { tidyMoney } from '../../lib/itemGrid.ts'
import { differs, useKeepTyping } from '../../lib/unsavedEdits.ts'
import ChoiceCell from './ChoiceCell.tsx'
import MoneyCell from './MoneyCell.tsx'

export type SaveCatalogItem = (id: number, input: CatalogInput) => Promise<{ saved: CatalogItem } | { error: string }>

type Props = {
  item: CatalogItem
  fields: CatalogField[]
  trades: string[]
  units: string[]
  onSave: SaveCatalogItem
  onSaved: (before: CatalogItem) => void
  onTyped: (id: number, typed: boolean) => void
  onOpen: (item: CatalogItem, place: string) => void
}

export const deskPlace = 'desk'

const fieldOf = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>('[data-field]')?.dataset.field as CatalogField | undefined

const isMoney = (field: CatalogField) => field === 'unitPrice' || field === 'unitCost'

function CatalogGridRow({ item, fields, trades, units, onSave, onSaved, onTyped, onOpen }: Props) {
  const [shown, setShown] = useState(item)
  const [draft, setDraft] = useState(() => catalogDraftOf(item))
  const [problem, setProblem] = useState<CatalogProblem | null>(null)
  const atFocus = useRef('')
  if (shown !== item) {
    setShown(item)
    if (!differs(draft, catalogDraftOf(shown))) {
      setDraft(catalogDraftOf(item))
    }
  }

  const typed = differs(draft, catalogDraftOf(item))
  useEffect(() => {
    if (typed) {
      onTyped(item.id, true)
      return () => onTyped(item.id, false)
    }
  }, [typed, item.id, onTyped])

  async function store(): Promise<boolean> {
    const read = readCatalogDraft(draft)
    if ('problem' in read) {
      setProblem(read.problem)
      return false
    }
    const result = await onSave(item.id, read.input)
    if ('error' in result) {
      setProblem({ field: 'name', text: result.error })
      return false
    }
    setDraft((current) => (current === draft ? catalogDraftOf(result.saved) : current))
    setProblem(null)
    onSaved(item)
    return true
  }

  const { form: row, submit: save } = useKeepTyping<HTMLTableRowElement>({ value: draft, saved: catalogDraftOf(item), what: item.name, save: store })

  function change(field: CatalogField, text: string) {
    setDraft((current) => ({ ...current, [field]: text }))
    setProblem(null)
  }

  function enter(event: FocusEvent) {
    const field = fieldOf(event.target)
    if (field) {
      atFocus.current = draft[field]
    }
  }

  function restore(event: KeyboardEvent) {
    const field = fieldOf(event.target)
    if (field && !event.defaultPrevented && gridAction(event.nativeEvent) === 'restore' && draft[field] !== atFocus.current) {
      event.preventDefault()
      change(field, atFocus.current)
    }
  }

  function leave(event: FocusEvent<HTMLTableRowElement>) {
    const field = fieldOf(event.target)
    const tidy = field && isMoney(field) ? tidyMoney(draft[field]) : ''
    if (field && tidy && tidy !== draft[field]) {
      setDraft((current) => ({ ...current, [field]: tidy }))
    }
    if (!row.current?.contains(event.relatedTarget) && typed) {
      void save()
    }
  }

  const rowId = catalogRowId(deskPlace, item.id)

  function cell(field: CatalogField) {
    const label = `${item.name}，${catalogFieldNames[field]}`
    const invalid = problem?.field === field
    const common = { label, value: draft[field], invalid, describedBy: invalid ? `${rowId}-problem` : undefined, onChange: (text: string) => change(field, text) }
    if (field === 'trade' || field === 'unit') {
      return <ChoiceCell id={`${rowId}-${field}`} choices={field === 'trade' ? trades : units} {...common} />
    }
    if (isMoney(field)) {
      return <MoneyCell placeholder={field === 'unitPrice' ? '未定價' : undefined} {...common} />
    }
    return (
      <input
        className="grid-cell"
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={common.describedBy}
        autoComplete="off"
        value={draft[field]}
        onChange={(event) => change(field, event.target.value)}
      />
    )
  }

  return (
    <tr ref={row} data-row={item.id} className="items-grid__row" onFocus={enter} onBlur={leave} onKeyDown={restore}>
      {fields.map((field) => (
        <td key={field} data-field={field} className={field === 'unitPrice' && draft.unitPrice.trim() === '' ? 'items-grid__cell--missing' : undefined}>
          {cell(field)}
          {field === 'name' && problem && (
            <p id={`${rowId}-problem`} className="items-grid__notes items-grid__issue items-grid__issue--shown" role="alert">
              還沒存：{problem.text}
            </p>
          )}
        </td>
      ))}
      <td className="catalog-grid__used">{item.lastUsedAt ? formatNearDate(item.lastUsedAt) : ''}</td>
      <td className="items-grid__actions">
        <button type="button" id={rowId} className="catalog-grid__open" tabIndex={-1} aria-label={`編輯或刪除 ${item.name}`} onClick={() => onOpen(item, deskPlace)}>
          ⋯
        </button>
      </td>
    </tr>
  )
}

export default memo(CatalogGridRow)
