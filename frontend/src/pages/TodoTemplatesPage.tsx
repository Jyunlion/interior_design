import { useEffect, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api/client.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { maxTemplateItems, parseTodoTemplates, todoTemplateDrafts, type TodoTemplateDraft } from '../lib/todoTemplates.ts'

function TodoTemplatesPage() {
  const [drafts, setDrafts] = useState<TodoTemplateDraft[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api
      .listTodoTemplates()
      .then((templates) => setDrafts(todoTemplateDrafts(templates)))
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function change(next: TodoTemplateDraft[]) {
    setDrafts(next)
    setNotice('')
  }

  function update(index: number, patch: Partial<TodoTemplateDraft>) {
    change((drafts ?? []).map((draft, i) => (i === index ? { ...draft, ...patch } : draft)))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseTodoTemplates(drafts ?? [])
    if ('error' in parsed) {
      setError(parsed.error)
      return
    }
    setBusy(true)
    try {
      setDrafts(todoTemplateDrafts(await api.replaceTodoTemplates(parsed.templates)))
      setError('')
      setNotice('已儲存，案件待辦的「套用範本」會用新的內容。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function restoreDefaults() {
    setBusy(true)
    try {
      setDrafts(todoTemplateDrafts(await api.resetTodoTemplates()))
      setError('')
      setNotice('已恢復預設範本。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title="待辦範本" backTo="/studio" />
      <p className="hint">在案件待辦按「套用範本」，可一次加入範本裡勾選的項目。交給業主的項目會出現在進度連結「待您處理」，請寫成給業主看的話。</p>
      {drafts === null ? (
        <>
          <ErrorText message={error} />
          {!error && <p className="muted">載入中…</p>}
        </>
      ) : (
        <form className="stack" onSubmit={handleSubmit}>
          {drafts.length === 0 && <p className="muted">目前沒有任何範本。</p>}
          {drafts.map((draft, index) => (
            <fieldset className="fieldset stack" key={index}>
              <legend>{draft.name.trim() || '新範本'}</legend>
              <label className="field">
                <span>範本名稱</span>
                <input className="input" value={draft.name} maxLength={20} placeholder="例：交屋前" onChange={(e) => update(index, { name: e.target.value })} />
              </label>
              <label className="field">
                <span>項目（一行一項，最多 {maxTemplateItems} 項）</span>
                <textarea className="input" rows={5} value={draft.text} onChange={(e) => update(index, { text: e.target.value })} />
              </label>
              <label className="checkbox">
                <input type="checkbox" checked={draft.forClient} onChange={(e) => update(index, { forClient: e.target.checked })} />
                <span>預設交辦給業主</span>
              </label>
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除範本${draft.name.trim() || '這個範本'}`}
                onClick={() => change(drafts.filter((_, i) => i !== index))}
              >
                刪除這個範本
              </button>
            </fieldset>
          ))}
          <button type="button" className="button button--quiet" onClick={() => change([...drafts, { name: '', forClient: true, text: '' }])}>
            ＋ 新增範本
          </button>
          <button type="button" className="button button--secondary button--block" disabled={busy} onClick={restoreDefaults}>
            恢復預設範本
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

export default TodoTemplatesPage
