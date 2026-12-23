import { useEffect } from 'react'

const siteLabel = /^【[^】]+】/

export function usePageTitle(title: string): void {
  useEffect(() => {
    if (title) {
      document.title = (siteLabel.exec(document.title)?.[0] ?? '') + title
    }
  }, [title])
}
