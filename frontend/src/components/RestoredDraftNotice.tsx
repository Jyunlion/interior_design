import { useEffect, useRef, useState } from 'react'
import { focusRegion } from '../lib/focus.ts'

type Props = { text: string; action: '清空重寫' | '放棄修改'; disabled?: boolean; onDiscard: () => void }

function RestoredDraftNotice({ text, action, disabled = false, onDiscard }: Props) {
  const [asking, setAsking] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const kept = useRef(false)

  useEffect(() => {
    if (asking) {
      box.current?.focus({ preventScroll: true })
    } else if (kept.current) {
      kept.current = false
      trigger.current?.focus({ preventScroll: true })
    }
  }, [asking])

  if (!asking) {
    return (
      <div className="notice notice--action">
        <span>{text}</span>
        <button ref={trigger} type="button" className="button button--secondary button--small" disabled={disabled} onClick={() => setAsking(true)}>
          {action}
        </button>
      </div>
    )
  }
  return (
    <div ref={box} tabIndex={-1} className="notice notice--warning stack" role="alertdialog" aria-label={action}>
      <p>
        <strong>{action}？</strong>還原回來的內容會不見，救不回來。
      </p>
      <div className="button-row button-row--split">
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => {
            kept.current = true
            setAsking(false)
          }}
        >
          留著
        </button>
        <button
          type="button"
          className="button button--danger button--small"
          disabled={disabled}
          onClick={() => {
            focusRegion(box.current?.parentElement)
            onDiscard()
          }}
        >
          確定{action}
        </button>
      </div>
    </div>
  )
}

export default RestoredDraftNotice
