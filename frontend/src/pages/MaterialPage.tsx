import { useEffect, useId, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { errorMessage, materialPhotoUrl, materialsApi } from '../api/client.ts'
import type { Material } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import MoneyReading from '../components/MoneyReading.tsx'
import MaterialDelete from '../components/MaterialDelete.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import PhotoUploader from '../components/PhotoUploader.tsx'
import { telHref } from '../lib/crews.ts'
import { formatShortDateTime, parseMoney } from '../lib/format.ts'
import { clearLocalMaterial, loadLocalMaterial, saveLocalMaterial } from '../lib/localDrafts.ts'
import { contactPhone, emptyMaterialForm, hasMaterialContent, materialsPath, maxMaterialPhotos, nextFromSameVendor, toMaterialForm, tradeChoices, type MaterialForm } from '../lib/materials.ts'
import { maxLeadDays, parseLeadDays } from '../lib/selectionOrders.ts'
import { sameTrade } from '../lib/tradeKey.ts'
import { commonUnits } from '../lib/units.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import '../styles/materials.css'

const materialUnits = commonUnits.filter((unit) => unit !== '式' && unit !== '處')

function MaterialPage() {
  const { materialId } = useParams()
  const id = materialId === undefined ? null : Number(materialId)
  const navigate = useNavigate()
  const vendorList = useId()
  const [restored, setRestored] = useState(() => (id === null ? loadLocalMaterial() : null))
  const [form, setForm] = useState<MaterialForm>(restored ?? emptyMaterialForm)
  const [opened, setOpened] = useState(form)
  const [library, setLibrary] = useState<Material[]>([])
  const [loaded, setLoaded] = useState(id === null)
  const [photosPending, setPhotosPending] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [round, setRound] = useState(0)
  const { fail, clear, message, errorId, control } = useFieldError<'name' | 'price' | 'leadDays' | 'photos'>()
  const phone = contactPhone(form.vendorContact)

  useEffect(() => {
    materialsApi
      .list()
      .then(setLibrary)
      .catch(() => setLibrary([]))
  }, [])

  useEffect(() => {
    if (id !== null) {
      materialsApi
        .get(id)
        .then((material) => {
          setForm(toMaterialForm(material))
          setOpened(toMaterialForm(material))
          setLoaded(true)
        })
        .catch((failure) => setError(errorMessage(failure)))
    }
  }, [id])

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
    setRestored(null)
    setRound((current) => current + 1)
  }

  async function store(onStored?: () => void): Promise<boolean> {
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
      await (id === null ? materialsApi.create(input) : materialsApi.update(id, input))
      onStored?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  function backToLibrary() {
    leaveQuietly(() => navigate(materialsPath, { replace: true }))
  }

  function addAnother() {
    startOver(nextFromSameVendor(form))
    setStatus(`已存「${form.name.trim()}」`)
    window.scrollTo({ top: 0 })
  }

  const { form: element } = useKeepTyping({ value: id === null ? opened : form, saved: opened, what: form.name.trim() || '材料', save: () => store() })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void store(() => {
      clearLocalMaterial()
      backToLibrary()
    })
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title={id === null ? '新增材料' : '材料'} backTo={materialsPath} />
      {!loaded && <ErrorText message={error} />}
      {restored && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restored.savedAt)} 還沒儲存的內容。`} action="清空重寫" onDiscard={() => startOver(emptyMaterialForm)} />}
      {loaded && (
        <form ref={element} className="stack" onSubmit={handleSubmit} noValidate>
          <div {...control('photos')} tabIndex={-1} role="group" aria-label="材料照片">
            <PhotoUploader
              key={round}
              upload={materialsApi.uploadPhoto}
              srcFor={materialPhotoUrl}
              photoIds={form.photoIds}
              onChange={(change) => {
                setForm((current) => ({ ...current, photoIds: change(current.photoIds) }))
                setStatus('')
                clear('photos')
              }}
              onPendingChange={setPhotosPending}
              addLabel={form.photoIds.length > 0 ? '再加照片' : '拍照或選照片'}
              alt="材料照片"
            />
            <ErrorText id={errorId('photos')} message={message('photos')} />
          </div>
          <label className="field">
            <span>名稱</span>
            <input
              className="input"
              placeholder="例：地磚"
              maxLength={60}
              value={form.name}
              {...control('name')}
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
          <h2 className="section-title">
            廠商與價格 <span className="muted">業主和師傅看不到</span>
          </h2>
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
          <ErrorText message={error} reveal />
          {id !== null && (
            <MaterialDelete
              onDelete={async () => {
                try {
                  await materialsApi.delete(id)
                  backToLibrary()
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
        </form>
      )}
    </main>
  )
}

export default MaterialPage
