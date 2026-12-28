import { usePrintPage } from './usePrintPage.ts'

function cssString(text: string): string {
  return `"${text.replace(/[\r\n\f]+/g, ' ').replace(/["\\]/g, '\\$&')}"`
}

const small = 'font-family: "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; font-size: 8pt; color: #56645f;'

export function bookPageCss(text: string): string {
  return `@page { size: A4 portrait; margin: 15mm 15mm 18mm; @bottom-left { content: ${cssString(text)}; ${small} } @bottom-right { content: counter(page) "／" counter(pages); ${small} } } @page :first { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }`
}

export function pageFooterCss(text: string, hasCover: boolean): string {
  return `@page { size: A4; margin: 15mm 14mm 17mm; @bottom-left { content: ${cssString(text)}; ${small} } @bottom-right { content: counter(page) "／" counter(pages); ${small} } }${
    hasCover ? ' @page :first { margin-bottom: 12mm; @bottom-left { content: none; } @bottom-right { content: none; } }' : ''
  }`
}

export function usePrintFooter(text: string, hasCover = false): void {
  usePrintPage(text && pageFooterCss(text, hasCover))
}
