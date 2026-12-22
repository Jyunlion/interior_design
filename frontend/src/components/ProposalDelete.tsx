import { useState } from 'react'
import { errorMessage } from '../api/client.ts'
import ErrorText from './ErrorText.tsx'

type Props = {
  label: string
  linkSent?: boolean
  onDelete: () => Promise<void>
}

function ProposalDelete({ label, linkSent = false, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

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
        刪除這一版
      </button>
    )
  }
  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label={`刪除${label}`}>
      <p>刪除後無法復原{linkSent ? '，業主手上的連結會失效' : ''}。</p>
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
