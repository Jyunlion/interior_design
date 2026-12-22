import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { DesignAgreement } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'

function OpenAgreementNotice({ agreement }: { agreement: DesignAgreement }) {
  const [stopped, setStopped] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const name = `第 ${agreement.version} 版`

  async function stop() {
    setBusy(true)
    try {
      await api.stopDesignAgreement(agreement.id)
      setStopped(true)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  if (stopped) {
    return (
      <p className="notice notice--done" role="status">
        {name}已停用，業主的舊連結打不開了。新版改好再傳給業主。
      </p>
    )
  }
  return (
    <div className="stack">
      <div className="notice notice--action notice--warning">
        <span>業主現在仍能簽{name}，新版還沒傳。</span>
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void stop()}>
          停用{name}
        </button>
      </div>
      <ErrorText message={error} />
    </div>
  )
}

export default OpenAgreementNotice
