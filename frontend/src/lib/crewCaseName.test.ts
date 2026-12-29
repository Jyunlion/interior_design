import { describe, expect, it } from 'vitest'
import { autoCaseName, clientInCaseName } from './crewCaseName.ts'

describe('a case name that tells the crew who the client is', () => {
  it.each([
    ['王先生 信義區住宅', '', '', '信義區住宅'],
    ['信義區王先生住宅', '', '', '信義區住宅'],
    ['王小明 信義區住宅', '王小明', '', '信義區住宅'],
    ['王小姐 台北市大安區和平東路 100 號', '王小姐', '', '台北市大安區和平東路 100 號'],
    ['信義區住宅（陳太太）', '', '', '信義區住宅'],
    ['林宅', '林美麗', '台北市中山區民權東路 96 號', '中山區住宅'],
    ['陳小姐的家', '', '', ''],
  ])('%s', (name, clientName, address, suggestion) => {
    expect(clientInCaseName({ name, clientName, address })).toEqual({ suggestion })
  })

  it.each([
    ['信義區住宅', '王先生', '台北市信義區'],
    ['林宅', '', ''],
    ['王品辦公室', '王', ''],
    ['', '王小明', ''],
  ])('says nothing about %s', (name, clientName, address) => {
    expect(clientInCaseName({ name, clientName, address })).toBeNull()
  })
})

describe('a case nobody named', () => {
  it.each([
    ['陳小姐', '板橋', '板橋 陳小姐'],
    ['陳小姐', '', '陳小姐'],
    ['', '板橋', '板橋'],
    ['陳小姐', '台北市信義區松仁路 100 號', '信義區住宅'],
    ['陳小姐', '台中市文心路四段 100 號 5 樓', '台中市 陳小姐'],
    ['陳小姐', '文心路四段 100 號 5 樓', '陳小姐'],
    ['', '', ''],
  ])('client %s at %s is called %s', (clientName, address, name) => {
    expect(autoCaseName({ clientName, address })).toBe(name)
  })
})
