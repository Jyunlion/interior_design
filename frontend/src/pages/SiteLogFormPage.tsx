import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoUploader from '../components/PhotoUploader.tsx'
import { todayInTaipei } from '../lib/format.ts'

function SiteLogFormPage() {
  const caseId = Number(useParams().caseId)
  const navigate = useNavigate()
  const [logDate, setLogDate] = useState(todayInTaipei())
  const [summary, setSummary] = useState('')
  const [concealedWork, setConcealedWork] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (concealedWork && photoIds.length === 0) {
      setError('隱蔽工程請至少上傳一張照片')
      return
    }
    setBusy(true)
    try {
      await api.createSiteLog(caseId, { logDate, summary, concealedWork, photoIds })
      navigate(`/cases/${caseId}?tab=logs`, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page">
      <PageHeader title="新增施工日誌" backTo={`/cases/${caseId}?tab=logs`} />
      <form className="stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>日期</span>
          <input className="input" type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} />
        </label>
        <label className="field">
          <span>今日施工內容</span>
          <textarea className="input" rows={4} value={summary} placeholder="例：水電師傅完成廚房配管，明天封板" onChange={(e) => setSummary(e.target.value)} />
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={concealedWork} onChange={(e) => setConcealedWork(e.target.checked)} />
          隱蔽工程（水電配管、防水等封板前）
        </label>
        <p className="hint">師傅在 LINE 傳來的照片，存到手機後從這裡加入。隱蔽工程封板後就看不到，一定要留照片。</p>
        <PhotoUploader caseId={caseId} photoIds={photoIds} onChange={setPhotoIds} />
        <ErrorText message={error} />
        <button className="button button--primary" type="submit" disabled={busy}>
          儲存日誌
        </button>
      </form>
    </main>
  )
}

export default SiteLogFormPage
