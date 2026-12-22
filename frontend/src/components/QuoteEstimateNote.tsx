import type { QuoteNote } from '../lib/useQuoteNote.ts'
import '../styles/estimate.css'

const maxNoteLength = 500

type Props = { note: QuoteNote; suggested: string }

function QuoteEstimateNote({ note, suggested }: Props) {
  return (
    <section className="card stack" aria-label="和概算不同的說明">
      <label className="field">
        <span>和先前概算不同，LINE 訊息會附這段說明</span>
        <textarea className="input estimate-note__text" rows={5} maxLength={maxNoteLength} value={note.text} onChange={(event) => note.change(event.target.value)} />
        <span className="hint">可以改成你的說法，清空就不附。</span>
      </label>
      {note.text !== suggested && (
        <button type="button" className="button button--quiet button--small" onClick={() => note.change(suggested)}>
          改回建議的說明
        </button>
      )}
    </section>
  )
}

export default QuoteEstimateNote
