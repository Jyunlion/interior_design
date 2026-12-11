import { useCallback, useEffect, useRef, useState } from 'react'

export type OpenedDocument = { kind: 'quote' } | { kind: 'change'; id: number }

export const clientDocumentListId = 'client-documents'

export function documentHash(document: OpenedDocument): string {
  return document.kind === 'quote' ? '#doc-quote' : `#doc-change-${document.id}`
}

export function parseDocumentHash(hash: string): OpenedDocument | null {
  if (hash === '#doc-quote') {
    return { kind: 'quote' }
  }
  const match = /^#doc-change-(\d+)$/.exec(hash)
  return match ? { kind: 'change', id: Number(match[1]) } : null
}

export function useOpenedDocument(): [OpenedDocument | null, (document: OpenedDocument) => void, () => void] {
  const [opened, setOpened] = useState(() => parseDocumentHash(window.location.hash))
  const pushed = useRef(false)

  useEffect(() => {
    const follow = () => setOpened(parseDocumentHash(window.location.hash))
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])

  const open = useCallback((target: OpenedDocument) => {
    pushed.current = true
    window.location.hash = documentHash(target)
    setOpened(target)
    window.scrollTo?.(0, 0)
  }, [])

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false
      window.history.back()
    } else {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    }
    setOpened(null)
    requestAnimationFrame(() => document.getElementById(clientDocumentListId)?.scrollIntoView?.({ block: 'start' }))
  }, [])

  return [opened, open, close]
}
