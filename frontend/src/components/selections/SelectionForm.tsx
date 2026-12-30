import { Suspense, useEffect, useEffectEvent, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { materialsApi } from '../../api/materials.ts'
import type { NewSelectionInput, Selection, SelectionDeadline, SelectionInput } from '../../api/types.ts'
import { applySelectionPrefill, asOptionOf } from '../../lib/materials.ts'
import { readOwnPriceForm, readPriceForm, toPriceForm } from '../../lib/selectionPrice.ts'
import { readSwapPrice, toSwapPriceForm, type SwapPriceForm, type SwapQuantity } from '../../lib/selectionSwap.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { foldedSummary, itemOffers, pictureSpec } from '../../lib/selectionForm.ts'
import { emptySelection } from '../../lib/selections.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useDecisionPreview } from '../../lib/useDecisionPreview.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import type { Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import FieldsFold from '../FieldsFold.tsx'
import type InspirationPicker from '../InspirationPicker.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SelectionPriceField from '../SelectionPriceField.tsx'
import SwapPriceField from '../SwapPriceField.tsx'
import SelectionTradeField from '../SelectionTradeField.tsx'
import CaseRoomPicks from '../case/CaseRoomPicks.tsx'
import NewSelectionDeadline from '../case/NewSelectionDeadline.tsx'
import { selectionTitle } from '../../lib/selectionDecisions.ts'
import PictureTiles from './PictureTiles.tsx'

const LazyInspirationPicker = lazyPage<ComponentProps<typeof InspirationPicker>>(() => import('../InspirationPicker.tsx'))

export type Suggest = (place: Pick<SelectionInput, 'location' | 'item'>) => string

export type TradeNeeds = { scheduled: string[]; suggest: Suggest; tradeNeeds: Needed[] }

type NeededField = 'item' | 'spec'

const noFiles: File[] = []

const missingLabels: Record<NeededField, string> = { item: '還缺項目', spec: '還缺品牌或照片' }

const missingErrors: typeof missingLabels = { item: '請點一個項目，或直接打名稱', spec: '沒有照片時，請寫品牌、型號或色號' }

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
  const [picking, setPicking] = useState<'materials' | 'inspirations' | null>(null)
  const [step, setStep] = useState<'picture' | 'details'>(setsDeadline ? 'picture' : 'details')
  const [brandFirst, setBrandFirst] = useState(!setsDeadline)
  const [chosenFiles, setChosenFiles] = useState<File[]>(noFiles)
  const [placing, setPlacing] = useState(initial.item === '')
  const [prefill, setPrefill] = useState<SelectionInput | null>(null)
  const [separateAt, setSeparateAt] = useState('')
  const [openedPrice] = useState<SwapPriceForm>(() => (swap && !clientBuys(initial) ? toSwapPriceForm(initial, swap.original, swap) : { ...toPriceForm(initial.priceDelta), quantity: '', unit: '' }))
  const [price, setPrice] = useState(openedPrice)
  const [deadline, setDeadline] = useState<SelectionDeadline>({})
  const priceField = useFieldError<'amount' | 'quantity' | 'unit'>()
  const needed = useFieldError<NeededField>()
  const form = useRef<HTMLFormElement>(null)
  const specInput = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<SelectionInput>) => setInput((current) => ({ ...current, ...patch }))

  const theirs = clientBuys(input)
  const trade = tradePicked ? input.trade : suggest(input)

  const known = useDecisionPreview(caseId, { ...input, trade }, deadline.leadDays, setsDeadline)

  const withPicture = input.photoIds.length > 0 || photosPending > 0
  const brandInFold = withPicture && !brandFirst
  const missing: NeededField | null = input.item.trim() === '' ? 'item' : input.spec.trim() === '' && !withPicture ? 'spec' : null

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
    if (missing) {
      needed.fail(missing, missingErrors[missing])
    } else if (readPrice() && !handling) {
      submission.start()
    }
  }

  async function store(): Promise<boolean> {
    const priced = readPrice()
    if (!priced) {
      return false
    }
    setBusy(true)
    const stored = await onSubmit({ ...input, spec: input.spec.trim() || pictureSpec, trade, ...priced, ...deadline, decideBy: deadline.decideBy || undefined })
    setBusy(false)
    return stored
  }

  async function finish() {
    if (await store()) {
      setDone(true)
    }
  }

  const complete = photosPending === 0 && !missing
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

  useEffect(() => {
    if (step === 'details' && setsDeadline) {
      const start = brandFirst ? specInput.current : form.current
      start?.focus({ preventScroll: true })
    }
  }, [step, setsDeadline, brandFirst])

  const items = openItems(input.location)
  const joined = setsDeadline && items.includes(input.item.trim())
  const askWhichItem = prefill !== null && !joined && items.length > 0 && separateAt !== input.location.trim()

  function startWith(files: File[]) {
    setChosenFiles(files)
    setPhotosPending(files.length)
    setStep('details')
  }

  function skipPicture() {
    setBrandFirst(true)
    setStep('details')
  }

  async function fillFrom(materialId: number) {
    const next = await materialsApi.toSelection(caseId, materialId)
    setInput((current) => applySelectionPrefill(current, next, prefill))
    setTradePicked((picked) => picked || next.trade !== '')
    setPrefill(next)
    setStep('details')
  }

  const swapFrom = swap && (
    <div className="swap-from">
      <strong>{[selectionTitle(swap.original), swap.original.trade, price.quantity.trim() && `${price.quantity.trim()} ${price.unit.trim()}`].filter(Boolean).join('・')}</strong>
      <span>原本：{swap.original.spec}</span>
    </div>
  )

  const { ref: specErrorRef, ...specControl } = needed.control('spec')
  const brandField = (
    <>
      <label className="field">
        <span>{swap ? '改成哪一款（品牌、型號或色號）' : '品牌、型號或色號'}</span>
        <input
          ref={(element) => {
            specInput.current = element
            specErrorRef(element)
          }}
          className="input"
          placeholder="例：冠軍 60x60 霧面灰"
          value={input.spec}
          {...specControl}
          onChange={(e) => {
            needed.clear('spec')
            set({ spec: e.target.value })
          }}
        />
      </label>
      <ErrorText id={needed.errorId('spec')} message={needed.message('spec')} />
    </>
  )

  const libraries = (
    <div className="selection-form__libraries">
      <button type="button" className="button button--secondary" onClick={() => setPicking('materials')}>
        從材料庫帶入
      </button>
      <button type="button" className="button button--secondary" onClick={() => setPicking('inspirations')}>
        從靈感圖庫挑
      </button>
    </div>
  )

  function pickItem(item: string) {
    needed.clear('item')
    set({ item })
  }

  const pickers = (
    <>
      {picking === 'materials' && <MaterialPicker onPick={(material) => fillFrom(material.id)} onClose={() => setPicking(null)} />}
      {picking === 'inspirations' && (
        <Suspense fallback={null}>
          <LazyInspirationPicker
            caseId={caseId}
            space={input.location}
            placed={input.photoIds}
            onAdd={(picked) => {
              setInput((current) => ({ ...current, photoIds: [...new Set([...current.photoIds, ...picked.map(({ photoId }) => photoId)])] }))
              setStep('details')
            }}
            onClose={() => setPicking(null)}
          />
        </Suspense>
      )}
    </>
  )

  if (step === 'picture') {
    return (
      <>
        <form ref={form} className="stack" onSubmit={(event) => event.preventDefault()}>
          {swapFrom || (!placing && <strong>{selectionTitle(input)}</strong>)}
          <PictureTiles onFiles={startWith} onMaterials={() => setPicking('materials')} onInspirations={() => setPicking('inspirations')} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--quiet" onClick={onCancel}>
              取消
            </button>
            <button type="button" className="button button--secondary" onClick={skipPicture}>
              沒有照片，直接填
            </button>
          </div>
        </form>
        {pickers}
      </>
    )
  }

  return (
    <>
      <form ref={form} tabIndex={-1} className="card stack selection-form" onSubmit={handleSubmit}>
        {swapFrom}
        <PhotoUploader
          caseId={caseId}
          photoIds={input.photoIds}
          onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))}
          onPendingChange={setPhotosPending}
          initialFiles={chosenFiles}
          camera
          addLabel="選照片"
          startTiles={() => (
            <button type="button" className="chip-link chip-link--add selection-form__picture" onClick={() => setStep('picture')}>
              ＋ 加照片
            </button>
          )}
        />
        {!brandInFold && brandField}
        {!swap && !placing && (
          <div className="row">
            <strong>{selectionTitle(input)}</strong>
            <button type="button" className="button button--quiet button--small" onClick={() => setPlacing(true)}>
              改位置或項目
            </button>
          </div>
        )}
        {!swap && placing && (
          <>
            <label className="field">
              <span>位置</span>
              <input className="input" placeholder="例：客浴" value={input.location} onChange={(e) => set({ location: e.target.value })} />
            </label>
            <CaseRoomPicks caseId={caseId} value={input.location} onPick={(location) => set({ location })} />
            <label className="field">
              <span>項目</span>
              <input className="input" placeholder="例：地磚" value={input.item} {...needed.control('item')} onChange={(e) => pickItem(e.target.value)} />
            </label>
            <ErrorText id={needed.errorId('item')} message={needed.message('item')} />
            <div className="chip-row" role="group" aria-label="常選的材料">
              {itemOffers(input.location, items).map((item) => {
                const picked = input.item.trim() === item
                return (
                  <button key={item} type="button" className={`chip-link${picked ? ' chip-link--active' : ''}`} aria-pressed={picked} onClick={() => pickItem(item)}>
                    {item}
                  </button>
                )
              })}
            </div>
          </>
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
        <FieldsFold
          title="更多"
          summary={foldedSummary({ spec: brandInFold ? input.spec : '', price, theirs, trade, deadline, known, note: input.note }) || (brandInFold ? '品牌、價差、工種、期限' : '價差、工種、期限')}
          matters={!setsDeadline || swap !== undefined}
          mustShow={(['amount', 'quantity', 'unit'] as const).some((field) => priceField.message(field) !== '')}
        >
          {withPicture && libraries}
          {brandInFold && brandField}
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
          {setsDeadline && <NewSelectionDeadline known={known} value={deadline} onChange={setDeadline} />}
          <label className="field">
            <span>備註（選填）</span>
            <input className="input" placeholder="例：貼法 1/3 錯縫、填縫劑淺灰" value={input.note} onChange={(e) => set({ note: e.target.value })} />
          </label>
        </FieldsFold>
        {submission.failed && (
          <LoadRetryNotice text="工班排程沒載入，不知道這項該給哪個工種看，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
        )}
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className={`button ${missing ? 'button--secondary' : 'button--primary'}`} disabled={handling || !(complete || missing)} aria-busy={handling}>
            {missing ? missingLabels[missing] : handling ? '處理中…' : submitLabel}
          </button>
        </div>
      </form>
      {pickers}
    </>
  )
}

export default SelectionForm
