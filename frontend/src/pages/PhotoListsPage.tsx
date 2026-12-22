import { useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api/client.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { photoListDrafts, maxPhotoListNames, parsePhotoLists, type PhotoListDraft } from '../lib/photoLists.ts'

function PhotoListsPage() {
  const [drafts, setDrafts] = useState<PhotoListDraft[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .listPhotoLists()
      .then((lists) => setDrafts(photoListDrafts(lists)))
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function change(next: PhotoListDraft[]) {
    setDrafts(next)
    setNotice('')
  }

  function update(index: number, patch: Partial<PhotoListDraft>) {
    change((drafts ?? []).map((draft, i) => (i === index ? { ...draft, ...patch } : draft)))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parsePhotoLists(drafts ?? [])
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setBusy(true)
    try {
      setDrafts(photoListDrafts(await api.replacePhotoLists(parsed.lists)))
      setError('')
      setNotice('已儲存，之後排工班會用新的清單；排好的工班不會變。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function restoreDefaults() {
    setBusy(true)
    try {
      setDrafts(photoListDrafts(await api.resetPhotoLists()))
      setError('')
      setNotice('已恢復預設內容。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="封起來前要拍的照片" backTo="/studio" />
      <p className="hint">排工班時依工種帶入，師傅在連結裡一項一項拍。沒列在這裡的工種不會要求拍照。工種可用「/」寫多個，例如「防水/泥作」。</p>
      {drafts === null ? (
        <>
          <ErrorText message={error} />
          {!error && <p className="muted">載入中…</p>}
        </>
      ) : (
        <form className="stack" onSubmit={handleSubmit}>
          {drafts.length === 0 && <p className="muted">目前沒有任何工種，排工班時不會帶入要拍的項目。</p>}
          {drafts.map((draft, index) => (
            <fieldset className="fieldset stack" key={index}>
              <legend>{draft.trade.trim() || '新工種'}</legend>
              <label className="field">
                <span>工種</span>
                <input className="input" value={draft.trade} maxLength={20} placeholder="例：水電" onChange={(e) => update(index, { trade: e.target.value })} />
              </label>
              <label className="field">
                <span>要拍的項目（一行一項，最多 {maxPhotoListNames} 項）</span>
                <textarea className="input" rows={5} value={draft.text} onChange={(e) => update(index, { text: e.target.value })} />
              </label>
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除這個工種${draft.trade.trim() && `：${draft.trade.trim()}`}`}
                onClick={() => change(drafts.filter((_, i) => i !== index))}
              >
                刪除這個工種
              </button>
            </fieldset>
          ))}
          <button type="button" className="button button--quiet" onClick={() => change([...drafts, { trade: '', text: '' }])}>
            ＋ 新增工種
          </button>
          <button type="button" className="button button--secondary button--block" disabled={busy} onClick={restoreDefaults}>
            恢復預設內容
          </button>
          <ErrorText message={error} reveal />
          <ActionBar status={notice}>
            <button className="button button--primary" type="submit" disabled={busy}>
              儲存
            </button>
          </ActionBar>
        </form>
      )}
    </main>
  )
}

export default PhotoListsPage
