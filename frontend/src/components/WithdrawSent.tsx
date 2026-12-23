import { useEffect, useRef, useState } from 'react'
import { revealMessage } from '../lib/reveal.ts'

type Props = {
  document: string
  resendLabel: string
  onWithdraw: () => void
}

function WithdrawSent({ document, resendLabel, onWithdraw }: Props) {
  const [confirming, setConfirming] = useState(false)
  const confirmBox = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (confirming) {
      revealMessage(confirmBox.current)
    }
  }, [confirming])

  if (!confirming) {
    return (
      <button type="button" className="button button--quiet button--small withdraw-sent" onClick={() => setConfirming(true)}>
        收回來改
      </button>
    )
  }

  return (
    <div ref={confirmBox} className="notice notice--warning withdraw-sent__confirm" role="alertdialog" aria-label={`收回${document}來改`}>
      <p>
        收回後，業主手上的連結會失效。{document}的內容都還在，改好再按「{resendLabel}」重傳。
      </p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setConfirming(false)}>
          先不收回
        </button>
        <button
          type="button"
          className="button button--danger button--small"
          onClick={() => {
            setConfirming(false)
            onWithdraw()
          }}
        >
          確定收回
        </button>
      </div>
    </div>
  )
}

export default WithdrawSent
