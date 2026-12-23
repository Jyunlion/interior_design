import { createContext, useContext } from 'react'
import { api, ApiError } from '../api/client.ts'
import type { ShareView } from '../api/types.ts'

type SharedPage = {
  fingerprint?: string
  changed: number
  reload?: () => Promise<void>
}

export const SharedPageContext = createContext<SharedPage>({ changed: 0 })

export function seenContent(fingerprint?: string): string[] {
  return fingerprint ? [fingerprint] : []
}

export function useSeenContent(): string[] {
  return seenContent(useContext(SharedPageContext).fingerprint)
}

export function useShareConfirm(token: string): (name: string, signature?: string) => Promise<ShareView> {
  const seen = useSeenContent()
  return (name, signature) => api.confirmShare(token, name, { signature, seen })
}

export function useReloadWhenChanged(): (failure: unknown) => Promise<boolean> {
  const { reload } = useContext(SharedPageContext)
  return async (failure) => {
    if (!reload || !(failure instanceof ApiError) || failure.code !== 'content_changed') {
      return false
    }
    try {
      await reload()
      return true
    } catch {
      return false
    }
  }
}
