import { useRef, useState, type KeyboardEvent } from 'react'
import { exclusionConflicts, type QuotedLine } from '../lib/exclusionConflicts.ts'
import { exclusionIdeas, exclusionsInTerms, exclusionText, maxExclusionLength, maxExclusions, withExclusions, type ExclusionSources } from '../lib/exclusions.ts'
import { isComposing } from '../lib/keyPress.ts'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import ItemActionsMenu from './ItemActionsMenu.tsx'
import UndoNotice from './UndoNotice.tsx'
import '../styles/quote-exclusions.css'

type Props = {
  exclusions: string[]
  terms: string
  items: QuotedLine[]
  sources: ExclusionSources
  onChange: (exclusions: string[], terms: string) => void
  onSeeItem: (key: string) => void
}

const ideasAtFirst = 6

type Moved = { exclusions: string[]; terms: string; into: string[]; left: string }

function QuoteExclusions({ exclusions, terms, items, sources, onChange, onSeeItem }: Props) {
  const [typed, setTyped] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [moved, setMoved] = useState<Moved | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const adding = useRef<HTMLInputElement>(null)
  const removal = useUndoableRemoval(exclusions, change)
  const conflicts = exclusionConflicts(exclusions, items)
  const ideas = exclusionIdeas(exclusions, items, sources)
  const inTerms = exclusionsInTerms(terms)
  const full = exclusions.length >= maxExclusions
  const canUndoMove = moved !== null && moved.into === exclusions && moved.left === terms

  function change(next: string[]) {
    onChange(next, terms)
  }

  function add(texts: string[]) {
    const next = withExclusions(exclusions, texts)
    if (next.length > exclusions.length) {
      change(next)
    }
  }

  function addTyped() {
    add([typed])
    setTyped('')
  }

  function edit(index: number, text: string) {
    change(exclusions.with(index, text.replace(/\n/g, '')))
  }

  function settle(index: number) {
    const text = exclusionText(exclusions[index])
    if (text === '') {
      change(exclusions.toSpliced(index, 1))
    } else if (text !== exclusions[index]) {
      edit(index, text)
    }
  }

  function move(index: number, to: number) {
    const next = exclusions.toSpliced(index, 1).toSpliced(to, 0, exclusions[index])
    change(next)
    requestAnimationFrame(() => list.current?.children[to]?.querySelector<HTMLElement>('.item-menu button')?.focus({ preventScroll: true }))
  }

  function moveFromTerms() {
    const into = withExclusions(exclusions, inTerms.found)
    setMoved({ exclusions, terms, into, left: inTerms.rest })
    onChange(into, inTerms.rest)
  }

  function undoMove() {
    if (moved) {
      onChange(moved.exclusions, moved.terms)
      setMoved(null)
    }
  }

  function onRowKey(event: KeyboardEvent) {
    if (event.key === 'Enter' && !isComposing(event.nativeEvent)) {
      event.preventDefault()
      adding.current?.focus()
    }
  }

  return (
    <section className="exclusions" aria-labelledby="exclusions-title">
      <h2 id="exclusions-title" className="exclusions__title">
        不含這些 {exclusions.length > 0 && <span className="muted">{exclusions.length} 條</span>}
      </h2>
      {inTerms.found.length > 0 && exclusions.length + inTerms.found.length <= maxExclusions && (
        <div className="notice notice--action">
          <span>條款裡寫了「不含{inTerms.found.join('、')}」</span>
          <button type="button" className="button button--secondary button--small" onClick={moveFromTerms}>
            移到這裡
          </button>
        </div>
      )}
      {canUndoMove && (
        <div className="notice notice--action" role="status">
          <span>已從條款移過來 {moved.into.length - moved.exclusions.length} 條</span>
          <button type="button" className="button button--quiet button--small" onClick={undoMove}>
            復原
          </button>
        </div>
      )}
      {exclusions.length > 0 && (
        <ol ref={list} className="exclusions__list">
          {exclusions.map((text, index) => {
            const conflict = conflicts.find(({ exclusion }) => exclusion === text)
            const name = text || `第 ${index + 1} 條`
            return (
              <li key={index}>
                <textarea
                  rows={1}
                  maxLength={maxExclusionLength}
                  aria-label={`不含第 ${index + 1} 條`}
                  value={text}
                  onChange={(event) => edit(index, event.target.value)}
                  onBlur={() => settle(index)}
                  onKeyDown={onRowKey}
                />
                <ItemActionsMenu
                  bare
                  label={`${name}的更多動作`}
                  actions={[
                    { label: '往上移', disabled: index === 0, onSelect: () => move(index, index - 1) },
                    { label: '往下移', disabled: index === exclusions.length - 1, onSelect: () => move(index, index + 1) },
                    { label: '刪除', danger: true, onSelect: () => removal.remove(text, name) },
                  ]}
                />
                {conflict && (
                  <p className="exclusions__conflict">
                    <span>報價裡有「{conflict.item}」</span>
                    <button type="button" className="button button--quiet button--small" aria-label={`看項目：${conflict.item}`} onClick={() => conflict.key && onSeeItem(conflict.key)}>
                      看項目
                    </button>
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      )}
      <UndoNotice removal={removal} />
      {!full && (
        <div className="exclusions__add">
          <input
            ref={adding}
            className="input"
            aria-label="加一條不含"
            placeholder="例：冷氣設備"
            maxLength={maxExclusionLength}
            enterKeyHint="done"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onPaste={(event) => {
              const lines = event.clipboardData.getData('text').split(/\r?\n/).filter((line) => line.trim())
              if (lines.length > 1) {
                event.preventDefault()
                add(lines.map((line) => line.slice(0, maxExclusionLength)))
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !isComposing(event.nativeEvent)) {
                event.preventDefault()
                addTyped()
              }
            }}
            onBlur={() => typed.trim() && addTyped()}
          />
          <button type="button" className="button button--secondary" disabled={!exclusionText(typed)} onClick={addTyped}>
            加入
          </button>
        </div>
      )}
      {!full && ideas.length > 0 && (
        <div className="chip-row" role="group" aria-label="常見的不含">
          {(showAll ? ideas : ideas.slice(0, ideasAtFirst)).map((text) => (
            <button key={text} type="button" className="chip-link" aria-label={`加入不含：${text}`} onClick={() => add([text])}>
              ＋ {text}
            </button>
          ))}
          {!showAll && ideas.length > ideasAtFirst && (
            <button type="button" className="chip-link exclusions__more" onClick={() => setShowAll(true)}>
              再看 {ideas.length - ideasAtFirst} 個
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export default QuoteExclusions
