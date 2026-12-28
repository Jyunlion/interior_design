import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import { materialsApi } from '../../api/materials.ts'
import type { NewSelectionInput, Selection, SelectionDeadline, SelectionInput } from '../../api/types.ts'
import { applySelectionPrefill, asOptionOf } from '../../lib/materials.ts'
import { readOwnPriceForm, readPriceForm, toPriceForm } from '../../lib/selectionPrice.ts'
import { readSwapPrice, toSwapPriceForm, type SwapPriceForm, type SwapQuantity } from '../../lib/selectionSwap.ts'
import { emptySelection } from '../../lib/selections.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import type { Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SelectionPriceField from '../SelectionPriceField.tsx'
import SwapPriceField from '../SwapPriceField.tsx'
import SelectionTradeField from '../SelectionTradeField.tsx'
import CaseRoomPicks from '../case/CaseRoomPicks.tsx'
import NewSelectionDeadline from '../case/NewSelectionDeadline.tsx'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

export type Suggest = (place: Pick<SelectionInput, 'location' | 'item'>) => string

export type TradeNeeds = { scheduled: string[]; suggest: Suggest; tradeNeeds: Needed[] }

type Props = TradeNeeds & {
  caseId: number
  taxRate: number
  signed: boolean
  openItems?: (location: string) => string[]
  clientBuys?: (place: Pick<SelectionInput, 'location' | 'item'>) => boolean
  initial?: SelectionInput
  swap?: { original: Selection } & SwapQuantity
  submitLabel: string
  setsDeadline?: boolean
  onSubmit: (input: NewSelectionInput) => Promise<boolean>
  onDone: () => void
  onCancel: () => void
}

function SelectionForm({ caseId, taxRate, signed, openItems = () => [], clientBuys = () => false, initial = emptySelection, swap, submitLabel, setsDeadline = false, scheduled, suggest, tradeNeeds, onSubmit, onDone, onCancel }: Props) {
  const [input, setInput] = useState<SelectionInput>(initial)
  const [tradePicked, setTradePicked] = useState(initial.trade !== '')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [picking, setPicking] = useState(false)
  const [prefill, setPrefill] = useState<SelectionInput | null>(null)
  const [separateAt, setSeparateAt] = useState('')
  const [openedPrice] = useState<SwapPriceForm>(() => (swap && !clientBuys(initial) ? toSwapPriceForm(initial, swap.original, swap) : { ...toPriceForm(initial.priceDelta), quantity: '', unit: '' }))
  const [price, setPrice] = useState(openedPrice)
  const [deadline, setDeadline] = useState<SelectionDeadline>({})
  const priceField = useFieldError<'amount' | 'quantity' | 'unit'>()
  const form = useRef<HTMLFormElement>(null)
  const asOption = setsDeadline && initial.item !== ''
  const set = (patch: Partial<SelectionInput>) => setInput((current) => ({ ...current, ...patch }))

  const theirs = clientBuys(input)
  const trade = tradePicked ? input.trade : suggest(input)

  const submission = useWhenLoaded(tradePicked ? [] : tradeNeeds, () => void finish())
  const handling = busy || submission.waiting

  function readPrice(): Partial<SelectionInput> | null {
    const read = theirs ? readOwnPriceForm(price) : swap ? readSwapPrice(price, swap.original) : readPriceForm(price)
    if ('error' in read) {
      priceField.fail(read.field, read.error)
      return null
    }
    const { delta, ...counted } = read
    return { priceDelta: delta, ...counted }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (readPrice() && !handling) {
      submission.start()
    }
  }

  async function store(): Promise<boolean> {
    const priced = readPrice()
    if (!priced) {
      return false
    }
    setBusy(true)
    const stored = await onSubmit({ ...input, trade, ...priced, ...deadline, decideBy: deadline.decideBy || undefined })
    setBusy(false)
    return stored
  }

  async function finish() {
    if (await store()) {
      setDone(true)
    }
  }

  const complete = photosPending === 0 && input.item.trim() !== '' && input.spec.trim() !== ''
  useUnsavedEdit({
    dirty: !done && (differs(input, initial) || differs(price, openedPrice) || Boolean(deadline.decideBy)),
    what: input.item.trim() || '選材',
    save: async () => complete && !handling && (tradePicked || allLoaded(tradeNeeds)) && store(),
    element: form,
  })

  const finished = useEffectEvent(onDone)
  useEffect(() => {
    if (done) {
      finished()
    }
  }, [done])

  const items = openItems(input.location)
  const joined = prefill !== null && items.includes(input.item.trim())
  const askWhichItem = prefill !== null && !joined && items.length > 0 && separateAt !== input.location.trim()

  async function fillFrom(materialId: number) {
    const next = await materialsApi.toSelection(caseId, materialId)
    setInput((current) => applySelectionPrefill(current, next, prefill))
    setTradePicked((picked) => picked || next.trade !== '')
    setPrefill(next)
  }

  return (
    <>
      <form ref={form} className="card stack" onSubmit={handleSubmit}>
        {swap && (
          <div className="swap-from">
            <strong>{[selectionTitle(swap.original), swap.original.trade, price.quantity.trim() && `${price.quantity.trim()} ${price.unit.trim()}`].filter(Boolean).join('・')}</strong>
            <span>原本：{swap.original.spec}</span>
          </div>
        )}
        <button type="button" className="button button--secondary" onClick={() => setPicking(true)}>
          從材料庫帶入
        </button>
        {!asOption && <CaseRoomPicks caseId={caseId} value={input.location} onPick={(location) => set({ location })} />}
        {!swap && (
          <div className="grid-2">
            <label className="field">
              <span>位置</span>
              <input className="input" placeholder="例：客浴" value={input.location} onChange={(e) => set({ location: e.target.value })} />
            </label>
            <label className="field">
              <span>項目</span>
              <input className="input" placeholder="例：地磚" value={input.item} onChange={(e) => set({ item: e.target.value })} />
            </label>
          </div>
        )}
        {askWhichItem && (
          <div className="notice notice--warning stack" role="group" aria-label="是不是同一項的選項">
            <p>「{input.location.trim()}」已經有還沒定案的選材，這個材料是其中一項的另一個選項嗎？</p>
            <div className="button-row">
              {items.map((item) => (
                <button key={item} type="button" className="button button--primary button--small" onClick={() => setInput((current) => asOptionOf(current, item, prefill))}>
                  是「{item}」的選項
                </button>
              ))}
              <button type="button" className="button button--secondary button--small" onClick={() => setSeparateAt(input.location.trim())}>
                不是，另一項
              </button>
            </div>
          </div>
        )}
        {joined && !swap && <p className="hint">會和「{input.item.trim()}」的其他選項放在一起，讓業主挑一個。</p>}
        <label className="field">
          <span>{swap ? '改成哪一款（品牌、型號或色號）' : '品牌、型號或色號'}</span>
          <input className="input" placeholder="例：冠軍 60x60 霧面灰" value={input.spec} onChange={(e) => set({ spec: e.target.value })} />
        </label>
        <label className="field">
          <span>備註（選填）</span>
          <input className="input" placeholder="例：貼法 1/3 錯縫、填縫劑淺灰" value={input.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        {swap && !theirs ? (
          <SwapPriceField value={price} taxRate={taxRate} signed={signed} field={priceField} onChange={setPrice} />
        ) : (
          <SelectionPriceField value={price} clientBuys={theirs} taxRate={taxRate} signed={signed} field={priceField} onChange={(next) => setPrice((current) => ({ ...current, ...next }))} />
        )}
        {!swap?.original.trade && (
          <SelectionTradeField
            value={trade}
            scheduled={scheduled}
            onChange={(next) => {
              setTradePicked(true)
              set({ trade: next })
            }}
          />
        )}
        {setsDeadline && <NewSelectionDeadline caseId={caseId} planned={{ ...input, trade }} value={deadline} onChange={setDeadline} />}
        <PhotoUploader caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} onPendingChange={setPhotosPending} />
        {submission.failed && (
          <LoadRetryNotice text="工班排程沒載入，不知道這項該給哪個工種看，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
        )}
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="button button--primary" disabled={handling || !complete} aria-busy={handling}>
            {handling ? '處理中…' : submitLabel}
          </button>
        </div>
      </form>
      {picking && <MaterialPicker onPick={(material) => fillFrom(material.id)} onClose={() => setPicking(false)} />}
    </>
  )
}

export default SelectionForm
