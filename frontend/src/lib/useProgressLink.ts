import { useState } from 'react'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

export type ProgressLink = {
  token: string
  shown: boolean
  error: string
  show: () => Promise<void>
  hide: () => void
  revoke: () => Promise<void>
}

export function useProgressLink(caseId: number): ProgressLink {
  const [link, setLink] = useState({ caseId, token: '', shown: false })
  const [error, setError] = useState('')

  async function attempt(action: () => Promise<void>) {
    try {
      await action()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function show() {
    return attempt(async () => {
      const { token } = await casePageApi.progressLink(caseId)
      setLink({ caseId, token, shown: true })
    })
  }

  const { token, shown } = link.caseId === caseId ? link : { token: '', shown: false }

  return {
    token,
    shown,
    error,
    show,
    hide: () => setLink({ caseId, token, shown: false }),
    revoke: () =>
      attempt(async () => {
        await casePageApi.revokeShareLink(token)
        setLink({ caseId, token: '', shown: false })
      }),
  }
}
