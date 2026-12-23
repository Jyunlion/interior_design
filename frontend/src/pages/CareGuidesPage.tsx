import UndoNotice from '../components/UndoNotice.tsx'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { careGuideDrafts, maxCareGuideTips, parseCareGuides, type CareGuideDraft } from '../lib/careGuides.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'

function CareGuidesPage() {
  const [drafts, setDrafts] = useState<CareGuideDraft[] | null>(null)
  const [stored, setStored] = useState(drafts)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .listCareGuides()
      .then((guides) => showStored(careGuideDrafts(guides)))
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function showStored(next: CareGuideDraft[]) {
    setDrafts(next)
    setStored(next)
  }

  function change(next: CareGuideDraft[]) {
    setDrafts(next)
    setNotice('')
  }

  const removal = useUndoableRemoval(drafts ?? [], change)

  function update(index: number, patch: Partial<CareGuideDraft>) {
    change((drafts ?? []).map((draft, i) => (i === index ? { ...draft, ...patch } : draft)))
  }

  async function store(): Promise<boolean> {
    const parsed = parseCareGuides(drafts ?? [])
    if ('error' in parsed) {
      setError(parsed.error)
      return false
    }
    setBusy(true)
    try {
      showStored(careGuideDrafts(await api.replaceCareGuides(parsed.guides)))
      setError('')
      setNotice('已儲存，已驗收案件的進度連結會顯示本案工種的保養須知。')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: drafts, saved: stored, what: '保養須知', save: store })

  async function restoreDefaults() {
    setBusy(true)
    try {
      showStored(careGuideDrafts(await api.resetCareGuides()))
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
      <PageHeader title="保養與使用須知" backTo="/studio" />
      <p className="hint">驗收後，業主的進度連結會列出本案工種的須知。工種可用「/」寫多個關鍵字，例如「泥作/磁磚」。</p>
      {drafts === null ? (
        <>
          <ErrorText message={error} />
          {!error && <p className="muted">載入中…</p>}
        </>
      ) : (
        <form ref={form} className="stack" onSubmit={submit}>
          {drafts.length === 0 && <p className="muted">目前沒有任何工種，業主連結不會顯示保養須知。</p>}
          {drafts.map((draft, index) => (
            <fieldset className="fieldset stack" key={index}>
              <legend>{draft.trade.trim() || '新工種'}</legend>
              <label className="field">
                <span>工種</span>
                <input className="input" value={draft.trade} maxLength={20} placeholder="例：冷氣" onChange={(e) => update(index, { trade: e.target.value })} />
              </label>
              <label className="field">
                <span>須知（一行一點，最多 {maxCareGuideTips} 行）</span>
                <textarea className="input" rows={5} value={draft.text} onChange={(e) => update(index, { text: e.target.value })} />
              </label>
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除這個工種${draft.trade.trim() && `：${draft.trade.trim()}`}`}
                onClick={() => removal.remove(draft, draft.trade.trim() || (draft.text.trim() ? '沒有名稱的工種' : ''))}
              >
                刪除這個工種
              </button>
            </fieldset>
          ))}
          <UndoNotice removal={removal} />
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

export default CareGuidesPage
