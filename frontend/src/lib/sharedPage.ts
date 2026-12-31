import { createContext, useContext } from 'react'
import type { ShareView } from '../api/types.ts'
import { shareApi } from '../api/share.ts'
import { ApiError } from '../api/request.ts'
import { type SendOnce, useSendOnce } from './sendOnce.ts'

type SharedPage = {
  fingerprint?: string
  changed: number
  reload?: () => Promise<void>
  refresh?: () => Promise<unknown>
}

export const SharedPageContext = createContext<SharedPage>({ changed: 0 })

export function seenContent(fingerprint?: string): string[] {
  return fingerprint ? [fingerprint] : []
}

export function takesNoAnswer({ quote, quoteRevision, proposal, designAgreement, constructionContract, drawingApproval }: ShareView): boolean {
  const replaced = [proposal, designAgreement, constructionContract, drawingApproval].some((document) => document?.superseded)
  return Boolean(replaced || quoteRevision || quote?.designCreditOutdated || quote?.expired || designAgreement?.expired || constructionContract?.quoteOutdated)
}

export function useSeenContent(): string[] {
  return seenContent(useContext(SharedPageContext).fingerprint)
}

export function useShareConfirm(token: string): (name: string, signature?: string) => Promise<ShareView> {
  const seen = useSeenContent()
  return (name, signature) => shareApi.confirmShare(token, name, { signature, seen })
}

export function useSharedSendOnce(): SendOnce {
  const { refresh } = useContext(SharedPageContext)
  return useSendOnce(() => refresh?.().catch(() => undefined)).sendOnce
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
