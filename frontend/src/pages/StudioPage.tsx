import { useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { Studio } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'

const emptyStudio: Studio = { name: '', phone: '', lineId: '', taxId: '', address: '' }

function StudioPage() {
  const [studio, setStudio] = useState<Studio>(emptyStudio)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .getStudio()
      .then(setStudio)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function update(patch: Partial<Studio>) {
    setStudio({ ...studio, ...patch })
    setNotice('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (studio.taxId.trim() && !/^\d{8}$/.test(studio.taxId.trim())) {
      setError('統一編號是 8 位數字')
      return
    }
    setBusy(true)
    try {
      setStudio(await api.saveStudio(studio))
      setError('')
      setNotice('已儲存，業主打開的連結與列印的單據會顯示這些資料。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="工作室資料" backTo="/" />
      <p className="hint">填了才會顯示在報價單、變更單、請款與進度連結的抬頭和頁尾，讓業主知道是誰開的單、怎麼聯絡。</p>
      <form className="stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>工作室名稱</span>
          <input className="input" value={studio.name} maxLength={60} placeholder="例：木與光室內設計" onChange={(e) => update({ name: e.target.value })} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>電話</span>
            <input className="input" type="tel" value={studio.phone} maxLength={30} onChange={(e) => update({ phone: e.target.value })} />
          </label>
          <label className="field">
            <span>LINE ID</span>
            <input className="input" value={studio.lineId} maxLength={40} onChange={(e) => update({ lineId: e.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>統一編號（選填）</span>
          <input className="input" inputMode="numeric" value={studio.taxId} maxLength={8} onChange={(e) => update({ taxId: e.target.value })} />
        </label>
        <label className="field">
          <span>地址（選填）</span>
          <input className="input" value={studio.address} maxLength={120} onChange={(e) => update({ address: e.target.value })} />
        </label>
        <ErrorText message={error} />
        {notice && <p className="notice">{notice}</p>}
        <ActionBar>
          <button className="button button--primary" type="submit" disabled={busy}>
            儲存
          </button>
        </ActionBar>
      </form>
    </main>
  )
}

export default StudioPage
