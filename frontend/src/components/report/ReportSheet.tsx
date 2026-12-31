import { useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { problemReportsApi } from '../../api/problemReports.ts'
import { errorMessage } from '../../api/request.ts'
import type { ProblemReport } from '../../api/types.ts'
import { shrinkPhoto } from '../../lib/photoResize.ts'
import { clearKeptReport, keepReport, keptReport, pageNow, reportMessage, screenNow } from '../../lib/problemReport.ts'
import { lineShareUrl } from '../../lib/share.ts'
import { useKeyboardInset } from '../../lib/useKeyboardInset.ts'
import { useModalFocus } from '../../lib/useModalFocus.ts'
import ErrorText from '../ErrorText.tsx'
import FilePicture from '../FilePicture.tsx'
import '../../styles/report-sheet.css'

export type ReportSheetProps = { title: string; opener: RefObject<HTMLElement | null>; onClose: () => void }

function ReportSheet({ title, opener, onClose }: ReportSheetProps) {
  const [page] = useState(pageNow)
  const [note, setNote] = useState(() => keptReport(page).note)
  const [photo, setPhoto] = useState(() => keptReport(page).photo)
  const [sent, setSent] = useState<ProblemReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  useModalFocus(sheet, opener, sent)
  useKeyboardInset(sheet)

  function write(text: string) {
    setNote(text)
    keepReport(page, { note: text })
    setError('')
  }

  function attach(file: File | null) {
    setPhoto(file)
    keepReport(page, { photo: file })
    setError('')
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const [chosen] = event.target.files ?? []
    event.target.value = ''
    if (chosen) {
      attach(chosen)
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!note.trim() && !photo) {
      setError('請寫一句或加一張圖')
      return
    }
    setBusy(true)
    try {
      setSent(await problemReportsApi.send({ page, title, note: note.trim(), screen: screenNow(), photo: photo && (await shrinkPhoto(photo)) }))
      clearKeptReport()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    }
  }

  return createPortal(
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉回報" tabIndex={-1} onClick={onClose} />
      <div ref={sheet} className="sheet report-sheet" role="dialog" aria-modal="true" aria-label="回報卡住的地方" onKeyDown={closeOnEscape}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{sent ? '收到了' : '哪裡卡住了？'}</h2>
          <button type="button" className="button button--quiet button--small" onClick={onClose}>
            關閉
          </button>
        </div>
        {sent ? (
          <>
            <p role="status">✓ 已記下「{title}」這一頁，開發者看得到。</p>
            <a className="button button--line button--block" href={lineShareUrl(reportMessage(sent))} target="_blank" rel="noreferrer">
              也用 LINE 告訴開發者
            </a>
          </>
        ) : (
          <form className="stack" onSubmit={send}>
            <label className="field">
              <span>想做什麼、卡在哪裡</span>
              <textarea className="input" rows={3} maxLength={1000} value={note} placeholder="例：想改單價，找不到在哪裡改" onChange={(event) => write(event.target.value)} />
            </label>
            {photo ? (
              <div className="report-sheet__photo">
                <FilePicture file={photo} alt="要附的圖" />
                <button type="button" className="button button--quiet button--small" onClick={() => attach(null)}>
                  移除
                </button>
              </div>
            ) : (
              <label className="button button--secondary button--block">
                ＋ 加截圖或照片
                <input className="visually-hidden" type="file" accept="image/*" onChange={choose} />
              </label>
            )}
            <p className="hint">會一起記下：{title}（這一頁的網址）、手機型號</p>
            <ErrorText message={error} reveal />
            <button type="submit" className="button button--primary button--block" disabled={busy}>
              {busy ? '送出中…' : '送出'}
            </button>
          </form>
        )}
      </div>
    </>,
    document.body,
  )
}

export default ReportSheet
