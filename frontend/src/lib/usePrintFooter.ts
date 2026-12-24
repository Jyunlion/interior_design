import { useEffect } from 'react'

function cssString(text: string): string {
  return `"${text.replace(/[\r\n\f]+/g, ' ').replace(/["\\]/g, '\\$&')}"`
}

export function pageFooterCss(text: string, hasCover: boolean): string {
  const small = 'font-family: "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; font-size: 8pt; color: #56645f;'
  return `@page { size: A4; margin: 15mm 14mm 17mm; @bottom-left { content: ${cssString(text)}; ${small} } @bottom-right { content: counter(page) "／" counter(pages); ${small} } }${
    hasCover ? ' @page :first { margin-bottom: 12mm; @bottom-left { content: none; } @bottom-right { content: none; } }' : ''
  }`
}

export function usePrintFooter(text: string, hasCover = false): void {
  useEffect(() => {
    if (!text || !('adoptedStyleSheets' in document)) {
      return
    }
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(pageFooterCss(text, hasCover))
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet)
    }
  }, [text, hasCover])
}
