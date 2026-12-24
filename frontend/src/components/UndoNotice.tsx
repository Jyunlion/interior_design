import { useEffect, useEffectEvent, useId, useRef } from 'react'
import { focusIsLost, focusRegion } from '../lib/focus.ts'
import { revealPanel } from '../lib/reveal.ts'
import type { OfferedUndo } from '../lib/useUndoableRemoval.ts'

type Props = { removal: OfferedUndo; reveal?: boolean }

type Restored = { scope: HTMLElement | null; label: string }

const removingLabel = /^(?:移除|刪除|拿掉)/

function focusRestored({ scope, label }: Restored) {
  const names = [...(scope?.querySelectorAll('button') ?? [])].filter((button) => removingLabel.test(button.getAttribute('aria-label') ?? ''))
  const own = names.find((button) => button.getAttribute('aria-label')?.endsWith(label))
  if (own) {
    own.focus({ preventScroll: true })
  } else {
    focusRegion(scope)
  }
}

function UndoNotice({ removal: { removedLabel, removals, undo, done = '已刪除' }, reveal = false }: Props) {
  const textId = useId()
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const restored = useRef<Restored | null>(null)

  const settle = useEffectEvent(() => {
    if (removedLabel) {
      restored.current = null
      if (reveal) {
        revealPanel(box.current)
      }
      if (focusIsLost()) {
        button.current?.focus({ preventScroll: true })
      }
    } else if (restored.current) {
      focusRestored(restored.current)
      restored.current = null
    }
  })

  useEffect(() => settle(), [removedLabel, removals])

  if (!removedLabel) {
    return null
  }
  return (
    <div ref={box} className="notice notice--action" role="status">
      <span id={textId}>{done}「{removedLabel}」</span>
      <button
        ref={button}
        type="button"
        className="button button--quiet button--small"
        aria-label={`復原「${removedLabel}」`}
        aria-describedby={textId}
        onClick={() => {
          restored.current = { scope: box.current?.parentElement ?? null, label: removedLabel }
          undo()
        }}
      >
        復原
      </button>
    </div>
  )
}

export default UndoNotice
