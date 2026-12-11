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
      <button type="button" className="button button--danger-text button--small withdraw-sent" onClick={() => setConfirming(true)}>
        撤回修改
      </button>
    )
  }

  return (
    <div ref={confirmBox} className="notice notice--warning withdraw-sent__confirm" role="alertdialog" aria-label={`撤回${document}`}>
      <p>
        撤回後，業主手上的連結會失效，打開只會看到「連結已失效」。{document}回到草稿可以修改，改好再按「{resendLabel}」產生新連結重傳。
      </p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setConfirming(false)}>
          不撤回
        </button>
        <button
          type="button"
          className="button button--danger button--small"
          onClick={() => {
            setConfirming(false)
            onWithdraw()
          }}
        >
          確定撤回
        </button>
      </div>
    </div>
  )
}

export default WithdrawSent
