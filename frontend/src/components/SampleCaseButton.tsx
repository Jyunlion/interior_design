import { useState } from 'react'
import { useNavigate } from 'react-router'
import { errorMessage } from '../api/client.ts'
import { sampleCaseApi } from '../api/sampleCase.ts'
import { wholeCase } from '../lib/attention.ts'
import ErrorText from './ErrorText.tsx'

function SampleCaseButton() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function open() {
    setBusy(true)
    setError('')
    try {
      const { id } = await sampleCaseApi.create()
      navigate(`/cases/${id}`, { state: wholeCase })
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <>
      <button type="button" className="button button--secondary button--block" disabled={busy} aria-busy={busy} onClick={() => void open()}>
        {busy ? '正在準備範例…' : '看範例案件'}
      </button>
      <ErrorText message={error} reveal />
    </>
  )
}

export default SampleCaseButton
