import { useState } from 'react'
import type { CaseDocument } from '../../api/types.ts'
import { tagsFrom, tradesOf } from '../../lib/drawingTrades.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import DrawingTradesField from '../DrawingTradesField.tsx'
import ErrorText from '../ErrorText.tsx'
import { designApi } from '../../api/design.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { document: CaseDocument; scheduled: string[]; onClose: () => void; onSaved: () => void }

function TradesEditor({ document, scheduled, onClose, onSaved }: Props) {
  const saved = document.trades ?? []
  const [tags, setTags] = useState(() => tagsFrom(saved))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      await designApi.setDocumentTrades(document.id, { trades: tradesOf(tags) })
      onSaved()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: tags, what: `${document.title}給誰看`, save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit}>
      <DrawingTradesField value={tags} known={[...scheduled, ...saved]} onChange={setTags} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存工種
        </button>
      </div>
    </form>
  )
}

export default TradesEditor
