import { describe, expect, it } from 'vitest'
import cases from './tradeKey.cases.json'
import { tradeLook, tradeShape, tradeTones } from './tradeIcons.ts'
import { sameTrade } from './tradeKey.ts'

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

describe('trade icons', () => {
  it('gives every name of a trade the icon of that trade', () => {
    const names = cases.keys.map(([name]) => name)
    for (const name of names) {
      for (const other of names.filter((candidate) => sameTrade(name, candidate))) {
        expect(tradeShape(other), `${name} and ${other}`).toBe(tradeShape(name))
      }
    }
    expect(tradeShape('木工')).toBe('carpentry')
    expect(tradeShape('打除工程')).toBe('demolition')
    expect(tradeShape('保護工程')).toBe('protection')
  })

  it('reads the first trade it knows from a combined name', () => {
    expect(tradeShape('空調/冷氣')).toBe('aircon')
    expect(tradeShape('防水／浴室')).toBe('waterproof')
    expect(tradeShape('庭園、水電')).toBe('utilities')
  })

  it('gives unknown and empty trades one neutral icon', () => {
    expect(tradeLook('庭園')).toMatchObject({ shape: 'other', tint: tradeTones.plain.tint })
    expect(tradeLook('')).toEqual(tradeLook('其他'))
  })

  it('tells the trades of a usual case apart by both shape and tint', () => {
    const usual = ['保護', '拆除', '水電', '泥作', '木作', '油漆', '系統櫃', '冷氣'].map(tradeLook)
    expect(new Set(usual.map(({ shape }) => shape)).size).toBe(usual.length)
    expect(new Set(usual.map(({ tint }) => tint)).size).toBeGreaterThanOrEqual(usual.length - 1)
  })

  it('keeps ink and icons readable on every tint and stays away from the warning yellow', () => {
    for (const { tint, ink } of Object.values(tradeTones)) {
      expect(contrast(tint, ink)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(tint, '#1c2b2d')).toBeGreaterThanOrEqual(7)
      expect(['#fff3c4', '#f5b800']).not.toContain(tint)
    }
  })
})
