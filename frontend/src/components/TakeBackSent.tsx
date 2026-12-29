import { useState } from 'react'
import { errorMessage } from '../api/request.ts'
import ErrorText from './ErrorText.tsx'

type Props = { onTakeBack: () => Promise<unknown> }

function TakeBackSent({ onTakeBack }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function takeBack() {
    setBusy(true)
    try {
      await onTakeBack()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="button button--quiet button--small take-back-sent" disabled={busy} onClick={() => void takeBack()}>
        其實還沒傳
      </button>
      <ErrorText message={error} />
    </>
  )
}

export default TakeBackSent
