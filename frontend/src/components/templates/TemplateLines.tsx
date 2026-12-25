import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { type Entry, moved, splitTyped, tooLongBy, type TradeTemplateRules, writtenLines } from '../../lib/tradeTemplates.ts'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import ErrorText from '../ErrorText.tsx'
import UndoNotice from '../UndoNotice.tsx'

type Props = {
  entries: Entry[]
  rules: TradeTemplateRules
  error: string
  newKey: () => number
  onChange: (entries: Entry[]) => void
}

const charactersPerRow = 15

function rowsFor(text: string): number {
  return Math.max(1, Math.ceil(text.length / charactersPerRow))
}

function TemplateLines({ entries, rules, error, newKey, onChange }: Props) {
  const [sorting, setSorting] = useState(false)
  const [removedAt, setRemovedAt] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const removal = useUndoableRemoval(entries, (next) => {
    if (next.length < entries.length) {
      setRemovedAt(entries.findIndex((entry) => !next.includes(entry)))
    }
    onChange(next)
  })
  const count = writtenLines(entries.map(({ text }) => text)).length

  function find<E extends HTMLElement>(selector: string): E | null {
    return list.current?.querySelector<E>(selector) ?? null
  }

  function writeIn(next: Entry[], key: number, caret: number) {
    flushSync(() => onChange(next))
    const field = find<HTMLTextAreaElement>(`[data-entry="${key}"] textarea`)
    field?.focus()
    field?.setSelectionRange(caret, caret)
  }

  function type(index: number, value: string, caret: number) {
    const entry = entries[index]
    if (!/[\r\n]/.test(value)) {
      onChange(entries.with(index, { ...entry, text: value }))
      return
    }
    const split = splitTyped(value, caret)
    const added = split.texts.map((text, at) => ({ key: at === 0 ? entry.key : newKey(), text }))
    writeIn(entries.toSpliced(index, 1, ...added), added[split.active].key, split.caret)
  }

  function addLine() {
    const blank = entries.find(({ text }) => !text.trim())
    const line = blank ?? { key: newKey(), text: '' }
    writeIn(blank ? entries : [...entries, line], line.key, line.text.length)
  }

  function toggleSorting() {
    removal.forget()
    if (!sorting) {
      onChange(entries.filter(({ text }) => text.trim()))
    }
    setSorting(!sorting)
  }

  function move(index: number, step: -1 | 1) {
    const { key } = entries[index]
    flushSync(() => onChange(moved(entries, index, step)))
    const [up, down] = list.current?.querySelectorAll<HTMLButtonElement>(`[data-entry="${key}"] button`) ?? []
    const wanted = step === -1 ? up : down
    const reachable = wanted?.disabled ? (step === -1 ? down : up) : wanted
    reachable?.focus()
  }

  const undo = <UndoNotice key="undo" removal={removal} />

  return (
    <div className="template-lines" role="group" aria-label={rules.linesName}>
      <div className="template-lines__head">
        <span>
          {rules.linesName}{' '}
          <span className={count > rules.maxLines ? 'error-text' : 'muted'}>
            {count}／{rules.maxLines} {rules.unit}
          </span>
        </span>
        {(sorting || count > 1) && (
          <button type="button" className="button button--quiet button--small" onClick={toggleSorting}>
            {sorting ? '排好了' : '調整順序'}
          </button>
        )}
      </div>
      <div ref={list} className="template-lines__list">
        {entries.flatMap((entry, index) => {
          const name = `第 ${index + 1} ${rules.unit}`
          const extra = tooLongBy(entry.text, rules)
          const row = sorting ? (
            <div key={entry.key} className="template-line" data-entry={entry.key}>
              <span className="template-line__fixed">{entry.text}</span>
              <button type="button" className="template-line__move" aria-label={`上移：${entry.text}`} disabled={index === 0} onClick={() => move(index, -1)}>
                <span aria-hidden="true">↑</span>
              </button>
              <button type="button" className="template-line__move" aria-label={`下移：${entry.text}`} disabled={index === entries.length - 1} onClick={() => move(index, 1)}>
                <span aria-hidden="true">↓</span>
              </button>
            </div>
          ) : (
            <div key={entry.key} className="template-line" data-entry={entry.key}>
              <div className="template-line__write">
                <textarea
                  className="input"
                  rows={rowsFor(entry.text)}
                  aria-label={name}
                  aria-invalid={extra > 0 || undefined}
                  aria-describedby={extra > 0 ? `template-line-${entry.key}` : undefined}
                  value={entry.text}
                  onChange={(event) => type(index, event.target.value, event.target.selectionStart)}
                />
                {extra > 0 && (
                  <p id={`template-line-${entry.key}`} className="error-text">
                    多了 {extra} 字
                  </p>
                )}
              </div>
              <button type="button" className="template-line__remove" aria-label={`刪除${name}：${entry.text.trim()}`} onClick={() => removal.remove(entry, entry.text.trim())}>
                <span aria-hidden="true">✕</span>
              </button>
            </div>
          )
          return index === removedAt ? [undo, row] : [row]
        })}
        {removedAt >= entries.length && undo}
      </div>
      <ErrorText message={error} />
      {!sorting && entries.length < rules.maxLines && (
        <button type="button" className="button button--quiet template-lines__add" onClick={addLine}>
          ＋ 加一{rules.unit}
        </button>
      )}
    </div>
  )
}

export default TemplateLines
