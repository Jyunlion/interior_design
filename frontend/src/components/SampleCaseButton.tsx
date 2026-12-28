import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { sampleCaseApi } from '../api/sampleCase.ts'
import { wholeCase } from '../lib/attention.ts'
import ErrorText from './ErrorText.tsx'
import { errorMessage } from '../api/request.ts'

const slowAfterMs = 8000

function SampleCaseButton() {
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    if (!busy) {
      return
    }
    const timer = window.setTimeout(() => setSlow(true), slowAfterMs)
    return () => window.clearTimeout(timer)
  }, [busy])

  async function open() {
    setBusy(true)
    setSlow(false)
    setError('')
    try {
      const { id } = await sampleCaseApi.create()
      if (button.current) {
        navigate(`/cases/${id}`, { state: wholeCase })
      }
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <>
      <button ref={button} type="button" className="button button--secondary button--block" disabled={busy} aria-busy={busy} onClick={() => void open()}>
        {busy ? (slow ? '還在準備，比平常久…' : '正在準備範例，再等幾秒…') : '看範例案件'}
      </button>
      <ErrorText message={error} reveal />
    </>
  )
}

export default SampleCaseButton
