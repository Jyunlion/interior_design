import { describe, expect, it } from 'vitest'
import index from './index.css?raw'
import { contrast } from './lib/colorMath.ts'

const code = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })
const meanings = ['due', 'due-soft', 'done', 'done-soft', 'on-done', 'later', 'amount', 'exceeded', 'tentative', 'edge', 'tick-ink', 'tick-on-done', 'marker', 'sample']
const styles = import.meta.glob<string>('./styles/*.css', { query: '?raw', import: 'default', eager: true })
const rootBlock = /:root \{[^}]*\}/
const values = Object.fromEntries([...(index.match(rootBlock)?.[0] ?? '').matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]))
const sheets = [{ name: 'index.css', css: index.replace(rootBlock, '') }, ...Object.entries(styles).map(([name, css]) => ({ name, css }))]

function hexOf(name: string): string {
  const value = values[name]
  const alias = value.match(/^var\(--([\w-]+)\)$/)
  const hex = alias ? hexOf(alias[1]) : value
  return hex.length === 4 ? `#${[...hex.slice(1)].map((digit) => digit + digit).join('')}` : hex
}

function sheetsWith(pattern: RegExp): string[] {
  return sheets.filter(({ css }) => pattern.test(css)).map(({ name }) => name)
}

describe('one meaning per color', () => {
  it('reads the real style sheets', () => {
    expect(sheets.length).toBeGreaterThan(100)
    expect(sheets.every(({ css }) => css.length > 0)).toBe(true)
  })

  it('names the yellow only once for each meaning', () => {
    expect(sheetsWith(/#f5b800|#fff3c4|--tape\b(?!-)|--tape-soft/i)).toEqual([])
  })

  it('is never given another value by one screen', () => {
    const redefined = new RegExp(`[\\s{;'"]--(${meanings.join('|')})['"]?:`)
    expect(meanings.filter((name) => !values[name])).toEqual([])
    expect(sheetsWith(redefined)).toEqual([])
    expect(Object.keys(code).filter((name) => redefined.test(code[name]))).toEqual([])
  })

  it('keeps stripes for what is still tentative', () => {
    expect(sheetsWith(/repeating-linear-gradient\(-?(45|55|135)deg[^;]*var\(--(due|done|exceeded|marker)/)).toEqual([])
  })

  it.each([
    ['done', 'due'],
    ['done', 'later'],
    ['done', 'amount'],
    ['exceeded', 'amount'],
    ['exceeded', 'due'],
    ['muted', 'surface'],
    ['muted', 'later'],
    ['ink', 'due'],
  ])('tells %s from %s at 3:1', (one, other) => {
    expect(contrast(hexOf(one), hexOf(other))).toBeGreaterThanOrEqual(3)
  })

  it.each([
    ['on-done', 'done'],
    ['ink', 'due'],
    ['ink', 'due-soft'],
    ['ink', 'later'],
    ['ink', 'amount'],
    ['muted', 'sample'],
    ['muted', 'later'],
  ])('keeps %s text readable on %s', (text, background) => {
    expect(contrast(hexOf(text), hexOf(background))).toBeGreaterThanOrEqual(4.5)
  })
})
