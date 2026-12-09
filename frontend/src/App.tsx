import { useEffect, useState } from 'react'
import { fetchHealth } from './api/health.ts'

type ApiState = 'checking' | 'online' | 'offline'

const apiStateLabels: Record<ApiState, string> = {
  checking: '連線中…',
  online: '後端已連線',
  offline: '後端未連線',
}

function App() {
  const [apiState, setApiState] = useState<ApiState>('checking')

  useEffect(() => {
    const controller = new AbortController()
    fetchHealth(controller.signal)
      .then((health) => setApiState(health.status === 'ok' ? 'online' : 'offline'))
      .catch(() => {
        if (!controller.signal.aborted) {
          setApiState('offline')
        }
      })
    return () => controller.abort()
  }, [])

  return (
    <main className="app">
      <h1>室內設計工具</h1>
      <p className={`api-status api-status--${apiState}`}>{apiStateLabels[apiState]}</p>
    </main>
  )
}

export default App
