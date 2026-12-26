import { usePrintPage } from './usePrintPage.ts'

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
  usePrintPage(text && pageFooterCss(text, hasCover))
}
