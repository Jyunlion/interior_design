import { useState } from 'react'
import type { TodoDueAnchor, TodoDueOffset, TodoTemplateInput } from '../../api/types.ts'
import { errorMessage } from '../../api/request.ts'
import { draftOffset, itemLines, maxTemplateItems, parseTodoTemplate, type TodoTemplateDraft } from '../../lib/todoTemplates.ts'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import SeenBy from '../SeenBy.tsx'

type Props = {
  start: TodoTemplateDraft
  adding: boolean
  otherNames: string[]
  onSave: (template: TodoTemplateInput) => Promise<unknown>
  onSaved: () => void
  onRemove: () => Promise<unknown>
  onClose: () => void
}

function TodoTemplateEditor({ start, adding, otherNames, onSave, onSaved, onRemove, onClose }: Props) {
  const [opened] = useState(start)
  const [draft, setDraft] = useState(start)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)

  function update(patch: Partial<TodoTemplateDraft>) {
    setDraft({ ...draft, ...patch })
    setError('')
  }

  async function save(): Promise<boolean> {
    const parsed = parseTodoTemplate(draft, otherNames)
    if ('error' in parsed) {
      setError(parsed.error)
      return false
    }
    setBusy(true)
    try {
      await onSave(parsed.template)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function undo(): Promise<boolean> {
    const before = parseTodoTemplate(opened, [])
    try {
      await ('template' in before ? onSave(before.template) : onRemove())
      return true
    } catch {
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: draft, what: opened.name || draft.name.trim() || '新範本', save, undo })
  const close = useGuardedClose(form, onClose)

  return (
    <form ref={form} className="template-editor stack" onSubmit={(event) => void submit(event).then((saved) => saved && onSaved())}>
      <label className="field">
        <span>範本名稱</span>
        <input className="input" value={draft.name} maxLength={20} placeholder="例：交屋前" onChange={(e) => update({ name: e.target.value })} />
      </label>
      <label className="field">
        <span>項目（一行一項，最多 {maxTemplateItems} 項）</span>
        <textarea className="input" rows={5} value={draft.text} onChange={(e) => update({ text: e.target.value })} />
      </label>
      <DueOffsetFields draft={draft} onChange={(title, offset) => update({ offsets: { ...draft.offsets, [title]: offset } })} />
      <label className="checkbox">
        <input type="checkbox" checked={draft.forClient} onChange={(e) => update({ forClient: e.target.checked })} />
        <span>
          交給業主做
          {draft.forClient && <SeenBy who="client" />}
        </span>
      </label>
      <ErrorText message={error} reveal />
      {removing ? (
        <DeleteConfirm label={`「${opened.name}」`} consequence="已經加到案件的待辦不會變。" onDelete={onRemove} onCancel={() => setRemoving(false)} />
      ) : (
        <div className="button-row button-row--split">
          {adding ? (
            <button type="button" className="button button--secondary" onClick={() => close()}>
              取消
            </button>
          ) : (
            <button type="button" className="button button--danger-text" aria-label={`刪除這個範本：${opened.name}`} onClick={() => setRemoving(true)}>
              刪除這個範本
            </button>
          )}
          <button type="submit" className="button button--primary" disabled={busy}>
            儲存
          </button>
        </div>
      )}
    </form>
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

export default TodoTemplateEditor
