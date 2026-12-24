import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { errorMessage, sessionApi } from '../api/request.ts'
import ErrorText from '../components/ErrorText.tsx'

function LoginPage() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await sessionApi.login(password)
      navigate(from, { replace: true })
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--narrow">
      <div className="brand">
        <span className="brand__mark" aria-hidden="true" />
        <h1>室內設計案件管理</h1>
      </div>
      <form className="stack" onSubmit={handleSubmit}>
        <label className="field">
          <span>密碼</span>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <ErrorText message={error} />
        <button className="button button--primary button--block" type="submit" disabled={busy || !password}>
          登入
        </button>
      </form>
    </main>
  )
}

export default LoginPage
