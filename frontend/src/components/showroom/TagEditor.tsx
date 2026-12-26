import { useEffect, useState } from 'react'
import { photoUrl } from '../../api/fileUrls.ts'
import { showroomApi } from '../../api/showroom.ts'
import { errorMessage } from '../../api/request.ts'
import type { Selection } from '../../api/types.ts'
import { specMissing } from '../../lib/shopTag.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { revealPanel } from '../../lib/reveal.ts'
import { readPrice } from '../../lib/showroom.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import TagFields, { type TagWords } from './TagFields.tsx'
import '../../styles/showroom.css'

type Props = { selection: Selection; stops: string[]; onSaved: () => void; onCancel: () => void }

function wordsOf(selection: Selection): TagWords {
  const { vendor = '', price = 0, unit = '' } = selection.seenAtShop ?? {}
  return { spec: specMissing(selection) ? '' : selection.spec, vendor, price: price > 0 ? String(price) : '', unit }
}

function TagEditor({ selection, stops, onSaved, onCancel }: Props) {
  const [value, setValue] = useState(() => wordsOf(selection))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = useFieldError<'price'>()

  async function save(): Promise<boolean> {
    const price = readPrice(value.price)
    if (price === null) {
      field.fail('price', '看不懂這個價格，只填數字就好，例如 320')
      return false
    }
    setBusy(true)
    try {
      await showroomApi.setSeen(selection.id, { ...value, price })
      onSaved()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value, what: `${selectionTitle(selection)}的標籤`, save })

  useEffect(() => revealPanel(form.current), [form])

  return (
    <form ref={form} className="showroom-tag" aria-label={`補標籤：${selectionTitle(selection)}`} onSubmit={(event) => void submit(event)}>
      {selection.photoIds.length > 0 && (
        <div className="showroom-tag__photos">
          {selection.photoIds.map((id, index) => (
            <img key={id} src={screenUrl(photoUrl(id))} alt={`${selectionTitle(selection)}的照片 ${index + 1}`} />
          ))}
        </div>
      )}
      <TagFields value={value} stops={stops} field={field} fixedSpec={selection.status !== 'draft' && !specMissing(selection)} onChange={(change) => setValue((current) => ({ ...current, ...change }))} />
      <ErrorText message={error} reveal />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存
        </button>
      </div>
    </form>
  )
}

export default TagEditor
