import { lazy, Suspense, useState } from 'react'
import { createPortal } from 'react-dom'
import type { FamilyOpinion, Selection } from '../../api/types.ts'
import { likedBy, whoSaid } from '../../lib/family.ts'
import { leadTimeText } from '../../lib/materialWall.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import type { SwapQuantity } from '../../lib/selectionSwap.ts'
import { ownPurchaseText, priceDeltaText, swapPriceText } from '../../lib/selectionPrice.ts'
import { selectionAnchor } from '../../lib/selections.ts'
import { seenText, specMissing } from '../../lib/shopTag.ts'
import FamilyNames from '../FamilyNames.tsx'
import AddSelectionPhoto from './AddSelectionPhoto.tsx'
import SelectionForm, { type TradeNeeds } from './SelectionForm.tsx'
import type { Run } from './SelectionTradeEditor.tsx'
import { useOptionMenu } from './useOptionMenu.tsx'
import { selectionsApi } from '../../api/selections.ts'
import { photoUrl } from '../../api/fileUrls.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

const TagEditor = lazy(() => import('../showroom/TagEditor.tsx'))

export type OptionActions = TradeNeeds & {
  taxRate: number
  signed: boolean
  run: Run
  onSaved: (id: number, text: string) => void
  onChoose: (selection: Selection, chosen: boolean) => void
  onDeleted: (selection: Selection) => void
}

type Props = OptionActions & {
  selection: Selection
  label: string
  compared: { price: boolean; lead: boolean }
  family: FamilyOpinion[]
  saved: string
  below: HTMLElement | null
  swap?: { original: Selection } & SwapQuantity
  onView: (photoId: number) => void
}

function Photo({ selection, title, onView, onAdded }: { selection: Selection; title: string; onView: (photoId: number) => void; onAdded: () => void }) {
  const { photoIds, spec, status } = selection
  if (photoIds.length === 0 && status !== 'draft') {
    return null
  }
  if (photoIds.length === 0) {
    return (
      <div className="option__bare">
        <span className="muted">沒有照片</span>
        <AddSelectionPhoto selection={selection} onAdded={onAdded} />
      </div>
    )
  }
  return (
    <button type="button" className="option__photo" aria-label={`看大圖：${spec}`} onClick={() => onView(photoIds[0])}>
      <img src={screenUrl(photoUrl(photoIds[0]))} alt={`${title} 樣品照片`} />
      {photoIds.length > 1 && <span aria-hidden="true">{photoIds.length} 張</span>}
    </button>
  )
}

function SelectionOption({ selection, label, compared, family, saved, below, swap, taxRate, signed, scheduled, suggest, tradeNeeds, run, onSaved, onChoose, onDeleted, onView }: Props) {
  const [editing, setEditing] = useState(false)
  const [tagging, setTagging] = useState(false)
  const { id, status, spec, note } = selection
  const draft = status === 'draft'
  const title = selectionTitle(selection)
  const price = ownPurchaseText(selection, '業主') || (swap ? swapPriceText(swap.original, selection) : priceDeltaText(selection.priceDelta))
  const lead = leadTimeText(selection.leadDays)
  const seen = seenText(selection.seenAtShop)
  function edit() {
    onSaved(id, '')
    setEditing(true)
  }

  const { menu, after } = useOptionMenu({ selection, run, onDeleted, onEdit: edit })

  if (editing) {
    return (
      <li className="option option--editing">
        <SelectionForm
          caseId={selection.caseId}
          taxRate={taxRate}
          signed={signed}
          initial={selection}
          clientBuys={() => Boolean(selection.clientBuys)}
          swap={swap}
          submitLabel="儲存"
          scheduled={scheduled}
          suggest={suggest}
          tradeNeeds={tradeNeeds}
          onCancel={() => setEditing(false)}
          onSubmit={(input) => run(() => selectionsApi.updateSelection(id, input))}
          onDone={() => {
            setEditing(false)
            onSaved(id, '已儲存')
          }}
        />
      </li>
    )
  }

  return (
    <li id={selectionAnchor(id)} className="option">
      <Photo selection={selection} title={title} onView={onView} onAdded={() => void run(() => Promise.resolve())} />
      <div className="option__head">
        {label && <span className="option__label">{label}</span>}
        {menu}
      </div>
      <p className="option__spec">{spec}</p>
      {seen && <p className="muted">店家標價 {seen}</p>}
      {specMissing(selection) && !tagging && (
        <button type="button" className="button button--secondary button--small" aria-label={`補型號：${title}`} onClick={() => setTagging(true)}>
          補型號
        </button>
      )}
      {tagging && (
        <Suspense fallback={null}>
          <TagEditor
            selection={selection}
            stops={[]}
            onCancel={() => setTagging(false)}
            onSaved={() => {
              setTagging(false)
              void run(() => Promise.resolve())
            }}
          />
        </Suspense>
      )}
      {(price || compared.price) && <p className={price ? 'selection-price' : 'muted'}>{price || '沒寫價差'}</p>}
      {(lead || compared.lead) && <p className={lead ? undefined : 'muted'}>{lead || '沒填交期'}</p>}
      {note && <p className="muted pre-wrap">{note}</p>}
      <FamilyNames text={likedBy(whoSaid(family, { selectionId: id }))} />
      {saved && (
        <p className="selection-saved" role="status">
          ✓ {saved}
        </p>
      )}
      {draft && (
        <button type="button" className="button button--secondary button--small option__pick" aria-label={`業主當面選定：${title}（${spec}）`} onClick={() => onChoose(selection, true)}>
          業主當面選定
        </button>
      )}
      {below && createPortal(after, below)}
    </li>
  )
}

export default SelectionOption
