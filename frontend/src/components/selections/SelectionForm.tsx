import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import { materialsApi } from '../../api/client.ts'
import type { NewSelectionInput, SelectionDeadline, SelectionInput } from '../../api/types.ts'
import { applySelectionPrefill, asOptionOf } from '../../lib/materials.ts'
import { readPriceForm, toPriceForm } from '../../lib/selectionPrice.ts'
import { emptySelection } from '../../lib/selections.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import type { Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SelectionPriceField from '../SelectionPriceField.tsx'
import SelectionTradeField from '../SelectionTradeField.tsx'
import MeasuredSpacePicks from '../case/MeasuredSpacePicks.tsx'
import NewSelectionDeadline from '../case/NewSelectionDeadline.tsx'

export type Suggest = (place: Pick<SelectionInput, 'location' | 'item'>) => string

export type TradeNeeds = { scheduled: string[]; suggest: Suggest; tradeNeeds: Needed[] }

type Props = TradeNeeds & {
  caseId: number
  taxRate: number
  openItems?: (location: string) => string[]
  initial?: SelectionInput
  submitLabel: string
  setsDeadline?: boolean
  onSubmit: (input: NewSelectionInput) => Promise<boolean>
  onDone: () => void
  onCancel: () => void
}

function SelectionForm({ caseId, taxRate, openItems = () => [], initial = emptySelection, submitLabel, setsDeadline = false, scheduled, suggest, tradeNeeds, onSubmit, onDone, onCancel }: Props) {
  const [input, setInput] = useState<SelectionInput>(initial)
  const [tradePicked, setTradePicked] = useState(initial.trade !== '')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [picking, setPicking] = useState(false)
  const [prefill, setPrefill] = useState<SelectionInput | null>(null)
  const [separateAt, setSeparateAt] = useState('')
  const [price, setPrice] = useState(() => toPriceForm(initial.priceDelta))
  const [deadline, setDeadline] = useState<SelectionDeadline>({})
  const priceField = useFieldError<'amount'>()
  const form = useRef<HTMLFormElement>(null)
  const asOption = setsDeadline && initial.item !== ''
  const set = (patch: Partial<SelectionInput>) => setInput((current) => ({ ...current, ...patch }))

  const trade = tradePicked ? input.trade : suggest(input)

  const submission = useWhenLoaded(tradePicked ? [] : tradeNeeds, () => void finish())
  const handling = busy || submission.waiting

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const priced = readPriceForm(price)
    if ('error' in priced) {
      priceField.fail('amount', priced.error)
    } else if (!handling) {
      submission.start()
    }
  }

  async function store(): Promise<boolean> {
    const priced = readPriceForm(price)
    if ('error' in priced) {
      priceField.fail('amount', priced.error)
      return false
    }
    setBusy(true)
    const stored = await onSubmit({ ...input, trade, priceDelta: priced.delta, ...deadline, decideBy: deadline.decideBy || undefined })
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
    dirty: !done && (differs(input, initial) || differs(price, toPriceForm(initial.priceDelta)) || Boolean(deadline.decideBy)),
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
        <button type="button" className="button button--secondary" onClick={() => setPicking(true)}>
          從材料庫帶入
        </button>
        {!asOption && <MeasuredSpacePicks caseId={caseId} value={input.location} onPick={(location) => set({ location })} />}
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
        {joined && <p className="hint">會和「{input.item.trim()}」的其他選項放在一起，讓業主挑一個。</p>}
        <label className="field">
          <span>品牌、型號或色號</span>
          <input className="input" placeholder="例：冠軍 60x60 霧面灰" value={input.spec} onChange={(e) => set({ spec: e.target.value })} />
        </label>
        <label className="field">
          <span>備註（選填）</span>
          <input className="input" placeholder="例：貼法 1/3 錯縫、填縫劑淺灰" value={input.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <SelectionPriceField value={price} taxRate={taxRate} field={priceField} onChange={setPrice} />
        <SelectionTradeField
          value={trade}
          scheduled={scheduled}
          onChange={(next) => {
            setTradePicked(true)
            set({ trade: next })
          }}
        />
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
