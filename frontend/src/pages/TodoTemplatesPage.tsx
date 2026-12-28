import UndoNotice from '../components/UndoNotice.tsx'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useEffect, useState } from 'react'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import type { TodoDueAnchor, TodoDueOffset } from '../api/types.ts'
import { draftOffset, itemLines, maxTemplateItems, parseTodoTemplates, todoTemplateDrafts, type TodoTemplateDraft } from '../lib/todoTemplates.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { casePageApi } from '../api/casePage.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'
import { errorMessage } from '../api/request.ts'

function TodoTemplatesPage() {
  const [drafts, setDrafts] = useState<TodoTemplateDraft[] | null>(null)
  const [stored, setStored] = useState(drafts)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    casePageApi
      .listTodoTemplates()
      .then((templates) => showStored(todoTemplateDrafts(templates)))
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function showStored(next: TodoTemplateDraft[]) {
    setDrafts(next)
    setStored(next)
  }

  function change(next: TodoTemplateDraft[]) {
    setDrafts(next)
    setNotice('')
  }

  const removal = useUndoableRemoval(drafts ?? [], change)

  function update(index: number, patch: Partial<TodoTemplateDraft>) {
    change((drafts ?? []).map((draft, i) => (i === index ? { ...draft, ...patch } : draft)))
  }

  function updateOffset(index: number, title: string, offset: TodoDueOffset) {
    const draft = (drafts ?? [])[index]
    if (draft) {
      update(index, { offsets: { ...draft.offsets, [title]: offset } })
    }
  }

  async function store(): Promise<boolean> {
    const parsed = parseTodoTemplates(drafts ?? [])
    if ('error' in parsed) {
      setError(parsed.error)
      return false
    }
    setBusy(true)
    try {
      showStored(todoTemplateDrafts(await listTemplatesApi.replaceTodoTemplates(parsed.templates)))
      setError('')
      setNotice('已儲存，案件待辦的「套用範本」會用新的內容。')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: drafts, saved: stored, what: '待辦範本', save: store })

  async function restoreDefaults() {
    setBusy(true)
    try {
      showStored(todoTemplateDrafts(await listTemplatesApi.resetTodoTemplates()))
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
      <p className="hint">交給業主的項目會出現在進度連結，請寫成給業主看的話。</p>
      {drafts === null ? (
        <>
          <ErrorText message={error} />
          {!error && <p className="muted">載入中…</p>}
        </>
      ) : (
        <form ref={form} className="stack" onSubmit={submit}>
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
              <DueOffsetFields draft={draft} onChange={(title, offset) => updateOffset(index, title, offset)} />
              <label className="checkbox">
                <input type="checkbox" checked={draft.forClient} onChange={(e) => update(index, { forClient: e.target.checked })} />
                <span>預設交辦給業主</span>
              </label>
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除這個範本${draft.name.trim() && `：${draft.name.trim()}`}`}
                onClick={() => removal.remove(draft, draft.name.trim() || (draft.text.trim() ? '沒有名稱的範本' : ''))}
              >
                刪除這個範本
              </button>
            </fieldset>
          ))}
          <UndoNotice removal={removal} />
          <button type="button" className="button button--quiet" onClick={() => change([...drafts, { name: '', forClient: true, text: '', offsets: {} }])}>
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

function DueOffsetFields({ draft, onChange }: { draft: TodoTemplateDraft; onChange: (title: string, offset: TodoDueOffset) => void }) {
  const titles = itemLines(draft.text)
  if (titles.length === 0) {
    return null
  }
  const dated = titles.filter((title) => draftOffset(draft, title).anchor).length
  return (
    <details className="due-offsets">
      <summary>到期日（{dated > 0 ? `${dated} 項已設` : '選填'}）</summary>
      <p className="hint">從預計開工日或預計完工日往前算（0 到 60 天，0 是當天）。</p>
      <ul className="due-offsets__list">
        {titles.map((title) => {
          const offset = draftOffset(draft, title)
          return (
            <li key={title} className="due-offsets__item">
              <span>{title}</span>
              <span className="due-offsets__controls">
                <select
                  className="input"
                  aria-label={`${title}的到期日`}
                  value={offset.anchor}
                  onChange={(e) => {
                    const anchor = e.target.value as TodoDueAnchor
                    onChange(title, { anchor, daysBefore: anchor ? offset.daysBefore : 0 })
                  }}
                >
                  <option value="">不設定</option>
                  <option value="start">開工前</option>
                  <option value="finish">完工前</option>
                </select>
                {offset.anchor && (
                  <label className="due-offsets__days">
                    <input
                      className="input"
                      type="number"
                      inputMode="numeric"
                      aria-label={`${title}提前幾天`}
                      value={Number.isNaN(offset.daysBefore) ? '' : offset.daysBefore}
                      onChange={(e) => onChange(title, { anchor: offset.anchor, daysBefore: e.target.value === '' ? Number.NaN : Number(e.target.value) })}
                    />
                    <span>天</span>
                  </label>
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

export default TodoTemplatesPage
