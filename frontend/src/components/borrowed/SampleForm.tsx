import { useState } from 'react'
import { borrowedApi, borrowedPhotoUrl } from '../../api/borrowed.ts'
import type { BorrowedPlaceInput, BorrowedSample } from '../../api/types.ts'
import { maxBorrowedAtOnce, returnDayPicks, vendorChoices } from '../../lib/borrowedSamples.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useQuickCases } from '../../lib/useQuickCases.ts'
import { useUndoableUpdate } from '../../lib/useUndoableRemoval.ts'
import ActionBar from '../ActionBar.tsx'
import ChipField from '../ChipField.tsx'
import ChooseCaseSheet from '../ChooseCaseSheet.tsx'
import DeleteConfirm from '../DeleteConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import MaterialPicker from '../MaterialPicker.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import UndoNotice from '../UndoNotice.tsx'
import ReturnDayField from './ReturnDayField.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'

type Piece = { key: number; photoId: number; name: string }

type Props = {
  sample?: BorrowedSample
  vendors: string[]
  files: File[]
  caseId: number
  onSaved: (samples: BorrowedSample[]) => void
  onDeleted: (id: number) => void
}

const casesShown = 3

let lastKey = 0
const newPiece = (photoId = 0): Piece => ({ key: ++lastKey, photoId, name: '' })

function SampleForm({ sample, vendors, files, caseId, onSaved, onDeleted }: Props) {
  const [today] = useState(todayInTaipei)
  const [place, setPlace] = useState<BorrowedPlaceInput>(() =>
    sample
      ? { vendor: sample.vendor, returnOn: sample.returnOn, caseId: sample.caseId, selectionId: sample.selectionId, materialId: sample.materialId }
      : { vendor: '', returnOn: returnDayPicks(today)[1].on, caseId, selectionId: 0, materialId: 0 },
  )
  const [pieces, setPieces] = useState<Piece[]>(() => (sample ? [{ key: 0, photoId: sample.photoId, name: sample.name }] : files.length > 0 ? [] : [newPiece()]))
  const [materialName, setMaterialName] = useState(sample?.materialName ?? '')
  const [pending, setPending] = useState(files.length)
  const [picking, setPicking] = useState<'case' | 'material' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { fail, clear, message, errorId, control } = useFieldError<'pieces' | 'vendor' | 'day'>()
  const { cases } = useQuickCases()
  const selections = useLoaded(place.caseId ? `selections-${place.caseId}` : null, () => casePageApi.listSelections(place.caseId))
  const removal = useUndoableUpdate(pieces, setPieces)

  const set = (change: Partial<BorrowedPlaceInput>) => setPlace((current) => ({ ...current, ...change }))
  const filled = pieces.filter(({ photoId, name }) => photoId || name.trim())

  function addPhoto(photoId: number) {
    clear('pieces')
    setPieces((current) => {
      const blank = current.findIndex((piece) => piece.photoId === 0)
      return blank >= 0 ? current.with(blank, { ...current[blank], photoId }) : [...current, newPiece(photoId)]
    })
  }

  async function store(): Promise<BorrowedSample[] | null> {
    if (pending > 0) {
      fail('pieces', '照片還沒傳完，傳好再存')
      return null
    }
    if (filled.length === 0) {
      fail('pieces', '請拍一張照片，或寫是什麼樣品')
      return null
    }
    if (filled.length > maxBorrowedAtOnce) {
      fail('pieces', `一次最多記 ${maxBorrowedAtOnce} 件，請分次記`)
      return null
    }
    if (!place.vendor.trim()) {
      fail('vendor', '請選或填跟誰借的')
      return null
    }
    if (!place.returnOn) {
      fail('day', '請選哪天要還')
      return null
    }
    setBusy(true)
    try {
      const samples = filled.map(({ photoId, name }) => ({ photoId, name }))
      const saved = sample ? [await borrowedApi.update(sample.id, { ...place, ...samples[0] })] : await borrowedApi.borrow({ ...place, samples })
      setError('')
      return saved
    } catch (failure) {
      setError(errorMessage(failure))
      return null
    } finally {
      setBusy(false)
    }
  }

  const typed = { place, pieces: pieces.map(({ photoId, name }) => [photoId, name]) }
  const { form } = useKeepTyping({ value: typed, what: '借來的樣品', save: async () => (await store()) !== null })

  const shownCases = [...cases.filter((c) => c.id === place.caseId), ...cases.filter((c) => c.id !== place.caseId)].slice(0, casesShown)
  const caseName = place.caseId === sample?.caseId ? sample.caseName : ''
  const choices = vendorChoices(vendors, place.vendor)
  const full = sample ? pieces.some(({ photoId }) => photoId !== 0) : filled.length >= maxBorrowedAtOnce

  return (
    <>
      <form
        ref={form}
        className="stack sample-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void store().then((saved) => saved && onSaved(saved))
        }}
      >
        <div {...control('pieces')} tabIndex={-1} role="group" aria-label="樣品">
          <PhotoUploader
            upload={borrowedApi.uploadPhoto}
            srcFor={borrowedPhotoUrl}
            onUploaded={addPhoto}
            onPendingChange={setPending}
            initialFiles={files}
            camera
            full={full}
            addLabel="選照片"
            waitingAction="存"
            gridClass="sample-pieces"
            tiles={pieces.map((piece, index) => {
              const label = `樣品 ${index + 1}`
              return (
                <div key={piece.key} className="sample-piece">
                  {piece.photoId ? <img src={borrowedPhotoUrl(piece.photoId)} alt={label} /> : <span className="sample-piece__blank">還沒拍</span>}
                  <input
                    className="input"
                    aria-label={`${label}是什麼`}
                    placeholder={piece.photoId ? '是什麼（選填）' : '例：灰色霧面磚'}
                    maxLength={60}
                    value={piece.name}
                    onChange={(event) => {
                      clear('pieces')
                      setPieces((current) => current.map((other) => (other.key === piece.key ? { ...other, name: event.target.value } : other)))
                    }}
                  />
                  {!sample && pieces.length > 1 && (
                    <button type="button" className="button button--quiet button--small" aria-label={`移除${label}`} onClick={() => removal.remove(piece, label)}>
                      移除
                    </button>
                  )}
                  {sample && piece.photoId !== 0 && (
                    <button type="button" className="button button--quiet button--small" onClick={() => setPieces([{ ...piece, photoId: 0 }])}>
                      換照片
                    </button>
                  )}
                </div>
              )
            })}
          />
          <UndoNotice removal={{ ...removal, done: '已移除' }} />
          <ErrorText id={errorId('pieces')} message={message('pieces')} />
        </div>

        <div {...control('vendor')} tabIndex={-1} role="group" aria-label="跟誰借的">
          {vendors.length === 0 ? (
            <label className="field">
              <span>跟誰借的</span>
              <input
                className="input"
                placeholder="例：冠軍建材"
                maxLength={50}
                value={place.vendor}
                onChange={(event) => {
                  clear('vendor')
                  set({ vendor: event.target.value })
                }}
              />
            </label>
          ) : (
            <ChipField
              label="跟誰借的"
              value={place.vendor}
              choices={choices}
              ready
              placeholder="例：冠軍建材"
              matches={(choice, value) => choice === value.trim()}
              onChange={(vendor) => {
                clear('vendor')
                set({ vendor })
              }}
            />
          )}
          <ErrorText id={errorId('vendor')} message={message('vendor')} />
        </div>

        <div {...control('day')} tabIndex={-1} role="group" aria-label="還的日期">
          <ReturnDayField
            label="哪天要還"
            value={place.returnOn}
            from={today}
            onChange={(returnOn) => {
              clear('day')
              set({ returnOn })
            }}
          />
          <ErrorText id={errorId('day')} message={message('day')} />
        </div>

        <div className="field">
          <span>帶去哪一案（選填）</span>
          <div className="chip-row" role="group" aria-label="帶去哪一案">
            {caseName && !shownCases.some(({ id }) => id === place.caseId) && (
              <button type="button" className="chip-link chip-link--active" aria-pressed onClick={() => set({ caseId: 0, selectionId: 0 })}>
                {caseName}
              </button>
            )}
            {shownCases.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                className={`chip-link${id === place.caseId ? ' chip-link--active' : ''}`}
                aria-pressed={id === place.caseId}
                onClick={() => set({ caseId: id === place.caseId ? 0 : id, selectionId: 0 })}
              >
                {name}
              </button>
            ))}
            {cases.length > casesShown && (
              <button type="button" className="chip-link" onClick={() => setPicking('case')}>
                其他案件
              </button>
            )}
          </div>
        </div>

        <details className="sample-form__links" open={place.selectionId !== 0 || place.materialId !== 0 || undefined}>
          <summary>對應的選材或材料（選填）</summary>
          <div className="stack">
            {place.caseId !== 0 && (selections.value?.length ?? 0) > 0 && (
              <label className="field">
                <span>這案的選材</span>
                <select className="input" value={place.selectionId} onChange={(event) => set({ selectionId: Number(event.target.value) })}>
                  <option value={0}>不指定</option>
                  {selections.value?.map(({ id, location, item, spec }) => (
                    <option key={id} value={id}>
                      {[location, item, spec].filter(Boolean).join(' ')}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {place.materialId !== 0 ? (
              <p className="notice notice--action">
                <span>材料庫：{materialName}</span>
                <button type="button" className="button button--quiet button--small" onClick={() => set({ materialId: 0 })}>
                  取消
                </button>
              </p>
            ) : (
              <button type="button" className="button button--secondary" onClick={() => setPicking('material')}>
                從材料庫選
              </button>
            )}
          </div>
        </details>

        {sample &&
          (deleting ? (
            <DeleteConfirm
              label="這件樣品"
              consequence="照片也會刪除。只是還給廠商的話，按「還了」就好。"
              onDelete={async () => {
                await borrowedApi.delete(sample.id)
                onDeleted(sample.id)
              }}
              onCancel={() => setDeleting(false)}
            />
          ) : (
            <button type="button" className="button button--danger-text button--block" onClick={() => setDeleting(true)}>
              刪除這件樣品
            </button>
          ))}
        <ActionBar notice={<ErrorText message={error} reveal />}>
          <button type="submit" className="button button--primary" disabled={busy || pending > 0}>
            {pending > 0 ? `還有 ${pending} 張在上傳` : sample || filled.length < 2 ? '存' : `存 ${filled.length} 件`}
          </button>
        </ActionBar>
      </form>
      {picking === 'case' && (
        <ChooseCaseSheet
          title="帶去哪一案"
          onChoose={(id) => {
            set({ caseId: id, selectionId: 0 })
            setPicking(null)
          }}
          onClose={() => setPicking(null)}
        />
      )}
      {picking === 'material' && (
        <MaterialPicker
          onPick={({ id, name, spec, vendor }) => {
            set({ materialId: id, vendor: place.vendor.trim() || vendor })
            setMaterialName([name, spec].filter(Boolean).join(' '))
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  )
}

export default SampleForm
