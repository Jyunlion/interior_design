import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { materialPhotoUrl, materialsApi } from '../api/materials.ts'
import type { Material } from '../api/types.ts'
import ActionBar from './ActionBar.tsx'
import ErrorText from './ErrorText.tsx'
import FieldsFold from './FieldsFold.tsx'
import MoneyReading from './MoneyReading.tsx'
import MaterialDelete from './MaterialDelete.tsx'
import RestoredDraftNotice from './RestoredDraftNotice.tsx'
import PhotoUploader from './PhotoUploader.tsx'
import PictureTiles from './selections/PictureTiles.tsx'
import { telHref } from '../lib/contactLinks.ts'
import { formatShortDateTime, parseMoney } from '../lib/format.ts'
import { clearLocalMaterial, loadLocalMaterial, saveLocalMaterial } from '../lib/localDrafts.ts'
import { contactPhone, emptyMaterialForm, hasMaterialContent, maxMaterialPhotos, nextFromSameVendor, toMaterialForm, tradeChoices, vendorSummary, type MaterialForm } from '../lib/materials.ts'
import { maxLeadDays, parseLeadDays } from '../lib/selectionOrders.ts'
import { sameTrade } from '../lib/tradeKey.ts'
import { commonUnits } from '../lib/units.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import '../styles/materials.css'
import { errorMessage } from '../api/request.ts'
import SeenBy from './SeenBy.tsx'

const materialUnits = commonUnits.filter((unit) => unit !== '式' && unit !== '處')

type Props = {
  id: number | null
  known?: Material
  listed?: Material[]
  onStored: (material: Material) => void
  onAdded?: (material: Material) => void
  onDeleted: (id: number) => void
  staysOpen?: boolean
}

function MaterialEditor({ id, known, listed, onStored, onAdded, onDeleted, staysOpen = false }: Props) {
  const vendorList = useId()
  const [restored, setRestored] = useState(() => (id === null ? loadLocalMaterial() : null))
  const [form, setForm] = useState<MaterialForm>(() => (known ? toMaterialForm(known) : (restored ?? emptyMaterialForm)))
  const [opened, setOpened] = useState(form)
  const [found, setFound] = useState<Material[]>([])
  const library = listed ?? found
  const needsLibrary = listed === undefined
  const [loaded, setLoaded] = useState(id === null || known !== undefined)
  const [photosPending, setPhotosPending] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [round, setRound] = useState(0)
  const [started, setStarted] = useState(() => id !== null || hasMaterialContent(form))
  const nameInput = useRef<HTMLInputElement | null>(null)
  const { fail, clear, message, errorId, control } = useFieldError<'name' | 'price' | 'leadDays' | 'photos'>()
  const { ref: nameRef, ...nameControl } = control('name')
  const phone = contactPhone(form.vendorContact)

  useEffect(() => {
    if (needsLibrary) {
      materialsApi
        .list()
        .then(setFound)
        .catch(() => setFound([]))
    }
  }, [needsLibrary])

  const waits = !loaded
  useEffect(() => {
    if (id !== null && waits) {
      materialsApi
        .get(id)
        .then((material) => {
          setForm(toMaterialForm(material))
          setOpened(toMaterialForm(material))
          setLoaded(true)
        })
        .catch((failure) => setError(errorMessage(failure)))
    }
  }, [id, waits])

  useEffect(() => {
    if (id !== null) {
      return
    }
    if (hasMaterialContent(form)) {
      saveLocalMaterial(form)
    } else {
      clearLocalMaterial()
    }
  }, [id, form])

  function set(change: Partial<MaterialForm>) {
    setForm((current) => ({ ...current, ...change }))
    setStatus('')
  }

  function startOver(next: MaterialForm) {
    setForm(next)
    setStarted(false)
    setRestored(null)
    setRound((current) => current + 1)
  }

  async function store(then?: (stored: Material) => void): Promise<boolean> {
    if (photosPending > 0) {
      fail('photos', '照片還沒傳完，傳好再儲存')
      return false
    }
    const price = form.price.trim() === '' ? 0 : parseMoney(form.price)
    if (form.name.trim() === '') {
      fail('name', '請填寫材料名稱')
      return false
    }
    if (form.photoIds.length > maxMaterialPhotos) {
      fail('photos', `最多 ${maxMaterialPhotos} 張照片，請移除幾張`)
      return false
    }
    if (price === null || price < 0) {
      fail('price', '參考價請填 0 以上的整數金額')
      return false
    }
    const leadText = (form.leadDays ?? '').trim()
    const leadDays = leadText === '' ? 0 : parseLeadDays(leadText)
    if (leadDays === null) {
      fail('leadDays', `交期請填 1 到 ${maxLeadDays} 天`)
      return false
    }
    setBusy(true)
    setError('')
    try {
      const input = { ...form, price, leadDays }
      const stored = await (id === null ? materialsApi.create(input) : materialsApi.update(id, input))
      then?.(stored)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  function countPending(pending: number) {
    setPhotosPending(pending)
    if (pending > 0) {
      setStarted(true)
    }
  }

  function skipPhoto() {
    flushSync(() => setStarted(true))
    nameInput.current?.focus()
  }

  function addAnother(stored: Material) {
    startOver(nextFromSameVendor(form))
    setStatus(`已存「${form.name.trim()}」`)
    onAdded?.(stored)
    if (!staysOpen) {
      window.scrollTo({ top: 0 })
    }
  }

  function finish(stored: Material) {
    clearLocalMaterial()
    if (staysOpen && id !== null) {
      setOpened(form)
      setStatus('已儲存')
    }
    onStored(stored)
  }

  const { form: element } = useKeepTyping({ value: id === null ? opened : form, saved: opened, what: form.name.trim() || '材料', save: () => store(staysOpen ? finish : undefined) })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store(finish)
  }

  return (
    <>
      {!loaded && <ErrorText message={error} />}
      {restored && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restored.savedAt)} 還沒儲存的內容。`} action="清空重寫" onDiscard={() => startOver(emptyMaterialForm)} />}
      {loaded && (
        <form ref={element} className="stack material-form" onSubmit={handleSubmit} noValidate>
          <div {...control('photos')} tabIndex={-1} role="group" aria-label="材料照片">
            <PhotoUploader
              key={round}
              upload={materialsApi.uploadPhoto}
              srcFor={materialPhotoUrl}
              photoIds={form.photoIds}
              onChange={(change) => {
                setStarted(true)
                setForm((current) => ({ ...current, photoIds: change(current.photoIds) }))
                setStatus('')
                clear('photos')
              }}
              onPendingChange={countPending}
              startTiles={(onFiles) => <PictureTiles onFiles={onFiles} />}
              camera
              addLabel="從相簿選"
              alt="材料照片"
            />
            <ErrorText id={errorId('photos')} message={message('photos')} />
          </div>
          {!started && (
            <ActionBar status={status}>
              <button type="button" className="button button--secondary" onClick={skipPhoto}>
                沒有照片，直接填
              </button>
            </ActionBar>
          )}
          {started && (
            <>
              <label className="field">
                <span>名稱</span>
                <input
                  className="input"
                  placeholder="例：地磚"
                  maxLength={60}
                  value={form.name}
                  {...nameControl}
                  ref={(element) => {
                    nameInput.current = element
                    nameRef(element)
                  }}
                  onChange={(e) => {
                    set({ name: e.target.value })
                    clear('name')
                  }}
                />
                <ErrorText id={errorId('name')} message={message('name')} />
              </label>
              <label className="field">
                <span>品牌、型號或色號（選填）</span>
                <input className="input" placeholder="例：冠軍 60x60 霧面灰" maxLength={200} value={form.spec} onChange={(e) => set({ spec: e.target.value })} />
              </label>
              <label className="field">
                <span>工種（選填）</span>
                <input className="input" placeholder="例：泥作" maxLength={30} value={form.trade} onChange={(e) => set({ trade: e.target.value })} />
              </label>
              <div className="chip-row" role="group" aria-label="工種快選">
                {tradeChoices(library).map((trade) => (
                  <button
                    key={trade}
                    type="button"
                    className={`chip-link${sameTrade(form.trade, trade) ? ' chip-link--active' : ''}`}
                    aria-pressed={sameTrade(form.trade, trade)}
                    onClick={() => set({ trade })}
                  >
                    {trade}
                  </button>
                ))}
              </div>
              <FieldsFold
                title={
                  <span>
                    廠商、價格、交期
                    <SeenBy who="me" />
                  </span>
                }
                summary={vendorSummary(form) || '還沒填'}
                matters={id !== null}
                mustShow={message('price') !== '' || message('leadDays') !== ''}
              >
                <label className="field">
                  <span>廠商（選填）</span>
                  <input className="input" list={vendorList} placeholder="例：大同建材" maxLength={50} value={form.vendor} onChange={(e) => set({ vendor: e.target.value })} />
                  <datalist id={vendorList}>
                    {[...new Set(library.map((material) => material.vendor).filter(Boolean))].map((vendor) => (
                      <option key={vendor} value={vendor} />
                    ))}
                  </datalist>
                </label>
                <div className="material-contact">
                  <label className="field">
                    <span>廠商聯絡方式（選填）</span>
                    <input className="input" placeholder="例：林小姐 0912-345-678" maxLength={100} value={form.vendorContact} onChange={(e) => set({ vendorContact: e.target.value })} />
                  </label>
                  {phone && (
                    <a className="button button--secondary" href={telHref(phone)}>
                      撥打
                    </a>
                  )}
                </div>
                <div className="grid-2">
                  <label className="field">
                    <span>參考價（NT$，選填）</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      placeholder="例：1800"
                      value={form.price}
                      {...control('price')}
                      onChange={(e) => {
                        set({ price: e.target.value })
                        clear('price')
                      }}
                    />
                  </label>
                  <label className="field">
                    <span>單位（選填）</span>
                    <input className="input" placeholder="例：坪" maxLength={10} value={form.unit} onChange={(e) => set({ unit: e.target.value })} />
                  </label>
                </div>
                <ErrorText id={errorId('price')} message={message('price')} />
                <MoneyReading text={form.price} explained={message('price') !== ''} />
                <div className="chip-row" role="group" aria-label="單位快選">
                  {materialUnits.map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      className={`chip-link${form.unit === unit ? ' chip-link--active' : ''}`}
                      aria-pressed={form.unit === unit}
                      onClick={() => set({ unit })}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
                <label className="field">
                  <span>平常交期（天，選填，用來算最晚哪天要訂）</span>
                  <input
                    className="input"
                    inputMode="numeric"
                    placeholder="例：14"
                    maxLength={3}
                    value={form.leadDays ?? ''}
                    {...control('leadDays')}
                    onChange={(e) => {
                      set({ leadDays: e.target.value })
                      clear('leadDays')
                    }}
                  />
                  <ErrorText id={errorId('leadDays')} message={message('leadDays')} />
                </label>
                <label className="field">
                  <span>備註（選填）</span>
                  <textarea className="input" rows={2} placeholder="例：少於 10 坪加運費" maxLength={500} value={form.note} onChange={(e) => set({ note: e.target.value })} />
                </label>
              </FieldsFold>
              <ErrorText message={error} reveal />
              {id !== null && (
                <MaterialDelete
                  onDelete={async () => {
                    try {
                      await materialsApi.delete(id)
                      onDeleted(id)
                    } catch (failure) {
                      setError(errorMessage(failure))
                    }
                  }}
                />
              )}
              <ActionBar status={status}>
                {id === null && (
                  <button type="button" className="button button--secondary" disabled={busy || photosPending > 0} onClick={() => void store(addAnother)}>
                    存好再加一個
                  </button>
                )}
                <button type="submit" className="button button--primary" disabled={busy || photosPending > 0}>
                  儲存
                </button>
              </ActionBar>
            </>
          )}
        </form>
      )}
    </>
  )
}

export default MaterialEditor
