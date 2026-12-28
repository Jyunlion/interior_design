import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../../api/client.ts'
import { leaveQuietly } from '../../lib/leaving.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

function StudioDevices() {
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function logoutEverywhere() {
    try {
      await api.logoutAll()
      leaveQuietly(() => navigate('/login'))
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="stack" aria-label="登入的裝置">
      <p className="hint">這一台也會登出，之後要重新輸入密碼。</p>
      {confirming ? (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setConfirming(false)}>
            取消
          </button>
          <button type="button" className="button button--danger" onClick={logoutEverywhere}>
            確定全部登出
          </button>
        </div>
      ) : (
        <button type="button" className="button button--secondary button--block" onClick={() => setConfirming(true)}>
          登出所有裝置
        </button>
      )}
      <ErrorText message={error} reveal />
    </section>
  )
}

export default StudioDevices
