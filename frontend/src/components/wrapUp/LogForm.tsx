import { useState } from 'react'
import { Link } from 'react-router'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { randomKey } from '../../lib/randomKey.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import type { LogSite } from '../../lib/wrapUp.ts'
import { recordInLog } from '../../lib/wrapUpLog.ts'
import { skip, unskip } from '../../lib/wrapUpSkips.ts'
import ErrorText from '../ErrorText.tsx'
import LogWords from '../sitelog/LogWords.tsx'
import type { Settled } from '../../lib/wrapUpLog.ts'

type Props = { site: LogSite; skipKey: string; onSaved: (settled: Settled) => void; onClose: () => void }

function LogForm({ site, skipKey, onSaved, onClose }: Props) {
  const { caseId, caseName, day, crews, trades, photoIds, log } = site
  const [key] = useState(randomKey)
  const [summary, setSummary] = useState('')
  const [left, setLeft] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const chosen = photoIds.filter((id) => !left.includes(id))

  async function save(): Promise<boolean> {
    if (summary.trim() === '') {
      setError('寫一句今天做了什麼')
      form.current?.querySelector('textarea')?.focus()
      return false
    }
    setBusy(true)
    setError('')
    try {
      const { text, undo } = await recordInLog(site, key, summary.trim(), chosen)
      if (left.length > 0) {
        skip(day, skipKey)
      }
      onSaved({
        text,
        undo: undo && (() => {
          unskip(day, skipKey)
          return undo()
        }),
      })
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: summary, what: `${caseName}今天的日誌`, save })

  return (
    <form ref={form} className="wrap-log" onSubmit={submit} aria-label={`${caseName}今天的日誌`}>
      <LogWords day={day} today={day} summary={summary} trades={trades} photos={0} placeholder="例：廚房配管完成，隔天封板" onChange={setSummary} />
      {photoIds.length > 0 && (
        <div className="wrap-photos" role="group" aria-label="放進日誌的照片">
          {photoIds.map((id, index) => {
            const on = !left.includes(id)
            return (
              <button key={id} type="button" className="wrap-photos__pick" aria-pressed={on} aria-label={`照片 ${index + 1} 放進日誌`} onClick={() => setLeft(on ? [...left, id] : left.filter((other) => other !== id))}>
                <img src={thumbUrl(photoUrl(id))} alt="" loading="lazy" />
              </button>
            )
          })}
        </div>
      )}
      <p className="hint">
        {crews.length > 0 && `在場：${crews.join('、')}。`}業主看得到日誌和照片。<Link to={`/cases/${caseId}/site-logs/${log && !log.onlyMe ? `${log.id}/edit` : 'new'}`}>加照片、改在場的人</Link>
      </p>
      <ErrorText message={error} reveal />
      <div className="wrap-row__actions">
        <button type="submit" className="button button--primary" disabled={busy}>
          {busy ? '儲存中…' : `存到${caseName}`}
        </button>
        <button type="button" className="button button--quiet" onClick={onClose}>
          先收起來
        </button>
      </div>
    </form>
  )
}

export default LogForm
