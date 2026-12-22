import { useState } from 'react'

function MaterialDelete({ onDelete }: { onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!confirming) {
    return (
      <button type="button" className="button button--danger-text button--block" onClick={() => setConfirming(true)}>
        從材料庫刪除
      </button>
    )
  }
  return (
    <div className="stack">
      <p className="hint">已帶進案件的選材和照片會留著。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setConfirming(false)}>
          不刪了
        </button>
        <button
          type="button"
          className="button button--danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await onDelete()
            setBusy(false)
          }}
        >
          確定刪除
        </button>
      </div>
    </div>
  )
}

export default MaterialDelete
