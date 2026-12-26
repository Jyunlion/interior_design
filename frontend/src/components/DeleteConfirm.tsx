import { useEffect, useRef, useState } from 'react'
import { revealMessage } from '../lib/reveal.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/delete-confirm.css'
import { errorMessage } from '../api/request.ts'

type Props = {
  label: string
  linkSent?: boolean
  consequence?: string
  onDelete: () => Promise<unknown>
  onCancel: () => void
}

function DeleteConfirm({ label, linkSent = false, consequence = '', onDelete, onCancel }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    revealMessage(box.current)
    box.current?.focus({ preventScroll: true })
  }, [])

  async function handleDelete() {
    setBusy(true)
    try {
      await onDelete()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <div ref={box} tabIndex={-1} className="notice notice--warning stack delete-confirm" role="alertdialog" aria-label={`刪除${label}`}>
      <p>
        <strong>刪除{label}？</strong>
      </p>
      <p>刪除後無法復原{linkSent ? '，業主手上的連結會失效' : ''}。</p>
      {consequence && <p>{consequence}</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          不刪除
        </button>
        <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => void handleDelete()}>
          確定刪除
        </button>
      </div>
    </div>
  )
}

export default DeleteConfirm
