import { useState } from 'react'
import { api, errorMessage } from '../api/client.ts'

export type ProgressLink = {
  token: string
  shown: boolean
  error: string
  prepare: () => Promise<void>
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

  function open(show: boolean) {
    return attempt(async () => {
      const { token } = await api.progressLink(caseId)
      setLink({ caseId, token, shown: show })
    })
  }

  const { token, shown } = link.caseId === caseId ? link : { token: '', shown: false }

  return {
    token,
    shown,
    error,
    prepare: () => open(shown),
    show: () => open(true),
    hide: () => setLink({ caseId, token, shown: false }),
    revoke: () =>
      attempt(async () => {
        await api.revokeShareLink(token)
        setLink({ caseId, token: '', shown: false })
      }),
  }
}
