import { useEffect, useRef, useState } from 'react'
import { revealMessage } from '../../lib/reveal.ts'

type Props = { week: string; label: string; busy: boolean; onTakeBack: () => void }

function TakeBackWeek({ week, label, busy, onTakeBack }: Props) {
  const [confirming, setConfirming] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (confirming) {
      revealMessage(box.current)
    }
  }, [confirming])

  if (!confirming) {
    return (
      <button type="button" className="button button--quiet button--small withdraw-sent" disabled={busy} onClick={() => setConfirming(true)}>
        {label}
      </button>
    )
  }
  return (
    <div ref={box} className="notice notice--warning withdraw-sent__confirm" role="alertdialog" aria-label={`收回${week}`}>
      <p>業主的進度頁會看不到{week}。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setConfirming(false)}>
          先不收回
        </button>
        <button type="button" className="button button--danger button--small" disabled={busy} onClick={onTakeBack}>
          確定收回
        </button>
      </div>
    </div>
  )
}

export default TakeBackWeek
