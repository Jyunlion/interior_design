import { useEffect } from 'react'

export function usePrintPage(css: string): void {
  useEffect(() => {
    if (!css || !('adoptedStyleSheets' in document)) {
      return
    }
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet)
    }
  }, [css])
}
