import { describe, expect, it } from 'vitest'
import { bookPageCss, pageFooterCss } from './usePrintFooter.ts'

describe('pageFooterCss', () => {
  it('names the document and counts the pages, except on the cover', () => {
    const css = pageFooterCss('木與光設計　報價單 第 2 版', true)
    expect(css).toContain('content: "木與光設計　報價單 第 2 版"')
    expect(css).toContain('counter(page)')
    expect(css).toContain('@page :first')
    expect(pageFooterCss('變更單', false)).not.toContain(':first')
  })

  it('cannot be broken out of by a name', () => {
    expect(pageFooterCss('A" } body { display: none\\\n', false)).toContain('content: "A\\" } body { display: none\\\\ "')
  })
})

describe('bookPageCss', () => {
  it('prints the cover to the edge without a page number', () => {
    const css = bookPageCss('林宅　設計定案說明書 第 1 版')
    expect(css).toContain('counter(page) "／" counter(pages)')
    expect(css).toMatch(/@page :first \{ margin: 0;.*content: none/)
  })
})
