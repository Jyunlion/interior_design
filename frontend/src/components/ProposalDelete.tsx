import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/client.ts'
import { revealMessage } from '../lib/reveal.ts'
import ErrorText from './ErrorText.tsx'

type Props = {
  label: string
  action?: string
  linkSent?: boolean
  consequence?: string
  onDelete: () => Promise<void>
}

function ProposalDelete({ label, action = '刪除這一版', linkSent = false, consequence = '', onDelete }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const confirmBox = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (confirming) {
      revealMessage(confirmBox.current)
    }
  }, [confirming])

  async function handleDelete() {
    setBusy(true)
    try {
      await onDelete()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (!confirming) {
    return (
      <button type="button" className="button button--danger-text button--small" onClick={() => setConfirming(true)}>
        {action}
      </button>
    )
  }
  return (
    <div ref={confirmBox} className="notice notice--warning stack" role="alertdialog" aria-label={`刪除${label}`}>
      <p>刪除後無法復原{linkSent ? '，業主手上的連結會失效' : ''}。</p>
      {consequence && <p>{consequence}</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setConfirming(false)}>
          不刪除
        </button>
        <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => void handleDelete()}>
          確定刪除
        </button>
      </div>
    </div>
  )
}

export default ProposalDelete
