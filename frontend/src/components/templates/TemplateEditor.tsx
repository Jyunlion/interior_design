import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { revealField } from '../../lib/reveal.ts'
import type { TradeLines } from '../../lib/tradeLists.ts'
import { type Entry, templateProblem, type TradeTemplateRules, writtenLines } from '../../lib/tradeTemplates.ts'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import ErrorText from '../ErrorText.tsx'
import TemplateLines from './TemplateLines.tsx'
import { errorMessage } from '../../api/request.ts'

type Props = {
  start: TradeLines
  adding: boolean
  otherTrades: string[]
  rules: TradeTemplateRules
  deletedEffect: (trade: string) => string
  newKey: () => number
  onSave: (list: TradeLines) => Promise<unknown>
  onSaved: () => void
  onRemove: () => Promise<unknown>
  onClose: () => void
}

type Problem = { at: 'trade' | 'lines' | 'save'; message: string }

function TemplateEditor({ start, adding, otherTrades, rules, deletedEffect, newKey, onSave, onSaved, onRemove, onClose }: Props) {
  const [opened] = useState(start)
  const [trade, setTrade] = useState(start.trade)
  const [entries, setEntries] = useState<Entry[]>(() => (start.lines.length > 0 ? start.lines : ['']).map((text) => ({ key: newKey(), text })))
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const pressedSave = useRef(false)
  const tradeErrorId = useId()
  const tradeField = useRef<HTMLInputElement>(null)

  const written = { trade: trade.trim(), lines: writtenLines(entries.map(({ text }) => text)) }

  async function save(): Promise<boolean> {
    const found = templateProblem(written, otherTrades, rules)
    setProblem(found)
    if (found) {
      return false
    }
    setBusy(true)
    try {
      await onSave(written)
      return true
    } catch (failure) {
      setProblem({ at: 'save', message: errorMessage(failure) })
      return false
    } finally {
      setBusy(false)
    }
  }

  async function undo(): Promise<boolean> {
    try {
      await (adding ? onRemove() : onSave(opened))
      return true
    } catch {
      return false
    }
  }

  const { form, submit } = useKeepTyping({ value: written, what: opened.trade || written.trade || '新工種', save, undo })
  const close = useGuardedClose(form, onClose)

  const showProblem = useEffectEvent(() => {
    if (problem && pressedSave.current && problem.at !== 'save') {
      const area = form.current
      revealField(problem.at === 'trade' ? tradeField.current : (area?.querySelector<HTMLElement>('textarea[aria-invalid]') ?? area?.querySelector<HTMLElement>('textarea, .template-lines button')))
    }
  })
  useEffect(() => showProblem(), [problem])

  function edit(change: () => void) {
    setProblem(null)
    change()
  }

  const group = rules.groups?.[opened.trade]
  const removeLabel = group ? '刪除這一列' : '刪除這個工種'
  const messageAt = (at: Problem['at']) => (problem?.at === at ? problem.message : '')

  return (
    <form
      ref={form}
      className="template-editor stack"
      onSubmit={(event) => {
        pressedSave.current = true
        void submit(event).then((saved) => {
          pressedSave.current = false
          if (saved) {
            onSaved()
          }
        })
      }}
    >
      {group ? (
        <p className="hint">{group}</p>
      ) : (
        <div>
          <label className="field">
            <span>工種</span>
            <input
              ref={tradeField}
              className="input"
              value={trade}
              maxLength={20}
              placeholder="例：水電，或「磁磚/泥作」"
              aria-invalid={messageAt('trade') ? true : undefined}
              aria-describedby={messageAt('trade') ? tradeErrorId : undefined}
              onChange={(event) => edit(() => setTrade(event.target.value))}
            />
          </label>
          <ErrorText id={tradeErrorId} message={messageAt('trade')} />
        </div>
      )}
      <TemplateLines entries={entries} rules={rules} error={messageAt('lines')} newKey={newKey} onChange={(next) => edit(() => setEntries(next))} />
      <ErrorText message={messageAt('save')} />
      {removing ? (
        <DeleteConfirm label={`「${opened.trade}」`} consequence={deletedEffect(opened.trade)} onDelete={onRemove} onCancel={() => setRemoving(false)} />
      ) : (
        <div className="button-row button-row--split">
          {adding ? (
            <button type="button" className="button button--secondary" onClick={() => close()}>
              取消
            </button>
          ) : (
            <button type="button" className="button button--danger-text" aria-label={`${removeLabel}：${opened.trade}`} onClick={() => setRemoving(true)}>
              {removeLabel}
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

export default TemplateEditor
