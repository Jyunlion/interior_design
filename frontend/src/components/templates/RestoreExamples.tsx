import { useState } from 'react'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

function RestoreExamples({ lost, onRestore }: { lost: string; onRestore: () => Promise<unknown> }) {
  const [phase, setPhase] = useState<'closed' | 'asking' | 'busy' | 'done'>('closed')
  const [error, setError] = useState('')

  async function restore() {
    setPhase('busy')
    try {
      await onRestore()
      setError('')
      setPhase('done')
    } catch (failure) {
      setError(errorMessage(failure))
      setPhase('asking')
    }
  }

  if (phase === 'closed' || phase === 'done') {
    return (
      <>
        {phase === 'done' && (
          <p className="hint" role="status">
            ✓ 已全部換回範例。
          </p>
        )}
        <button type="button" className="button button--quiet template-add" onClick={() => setPhase('asking')}>
          全部換回範例
        </button>
      </>
    )
  }
  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label="全部換回範例">
      <p>{lost}，你改過和新增的內容會不見，救不回來。</p>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setPhase('closed')}>
          先不換
        </button>
        <button type="button" className="button button--danger button--small" disabled={phase === 'busy'} onClick={() => void restore()}>
          確定全部換回
        </button>
      </div>
    </div>
  )
}

export default RestoreExamples
