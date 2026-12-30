import type { Page } from '@playwright/test'

export async function brokenNumbers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const token = /[-−+]?NT\$\s?[\d,]+|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}\/\d{1,2}|0\d{1,3}-\d{3,4}-?\d{3,4}|09\d{8}|\d{1,3}(?:,\d{3})+/g
    const broken: string[] = []
    const walker = document.createTreeWalker(document.querySelector('.share-page') ?? document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('.visually-hidden')) {
        continue
      }
      for (const match of (node.textContent ?? '').matchAll(token)) {
        const range = document.createRange()
        range.setStart(node, match.index)
        range.setEnd(node, match.index + match[0].length)
        const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)))
        if (lines.size > 1) {
          broken.push(`${match[0]} in ${node.textContent}`)
        }
      }
    }
    return broken
  })
}

export async function collidingText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const boxes: { text: string; rect: DOMRect }[] = []
    const problems: string[] = []
    const walker = document.createTreeWalker(document.querySelector('.share-page') ?? document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? ''
      const parent = node.parentElement
      if (!text || !parent?.checkVisibility() || parent.closest('.action-bar, .visually-hidden')) {
        continue
      }
      const range = document.createRange()
      range.selectNodeContents(node)
      const frame = parent.closest('li, td, .card, .notice, .share-page')?.getBoundingClientRect()
      for (const rect of range.getClientRects()) {
        if (/\d/.test(text) && frame && rect.right > frame.right + 1) {
          problems.push(`${text} leaves its box`)
        }
        const hit = boxes.find((box) => Math.min(box.rect.right, rect.right) - Math.max(box.rect.left, rect.left) > 2 && Math.min(box.rect.bottom, rect.bottom) - Math.max(box.rect.top, rect.top) > rect.height / 2)
        if (hit) {
          problems.push(`${text} covers ${hit.text}`)
        }
        boxes.push({ text, rect })
      }
    }
    return problems
  })
}

export async function textUnderToggle(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const toggle = document.querySelector('.large-text-toggle')?.getBoundingClientRect()
    const header = document.querySelector('.doc-header, .progress-hero, .quote-cover')
    if (!toggle || !header) {
      return ['the page has no header with a text size button']
    }
    const covered: string[] = []
    const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement?.closest('.large-text-toggle')) {
        continue
      }
      const range = document.createRange()
      range.selectNodeContents(node)
      const hit = [...range.getClientRects()].some((rect) => Math.min(rect.right, toggle.right) - Math.max(rect.left, toggle.left) > 0 && Math.min(rect.bottom, toggle.bottom) - Math.max(rect.top, toggle.top) > 0)
      if (hit) {
        covered.push(node.textContent ?? '')
      }
    }
    return covered
  })
}

export async function cutOffDates(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cut: string[] = []
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="date"]')) {
      const width = input.getBoundingClientRect().width
      const shown = input.style.cssText
      input.style.cssText = 'width: max-content; min-width: 0; max-width: none; justify-self: start'
      const needed = input.getBoundingClientRect().width
      input.style.cssText = shown
      if (needed > width + 1) {
        cut.push(`${input.value} needs ${needed} of ${width}`)
      }
    }
    for (const button of document.querySelectorAll<HTMLElement>('.share-page button, .share-page p')) {
      if (/\d\/\d/.test(button.textContent ?? '') && button.scrollWidth > button.clientWidth + 1) {
        cut.push(`${button.textContent} is wider than its box`)
      }
    }
    return cut
  })
}
