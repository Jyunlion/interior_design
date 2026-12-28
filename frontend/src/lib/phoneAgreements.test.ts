import { describe, expect, it } from 'vitest'
import { guessedKind, phoneAgreementMessage } from './phoneAgreements.ts'

describe('the kind of what was agreed', () => {
  it.each([
    ['1/5 早上進場', 'date'],
    ['禮拜三再來', 'date'],
    ['改到 8 號', 'date'],
    ['加一個迴路 3000', 'price'],
    ['1/5 進場，多做加 2400', 'price'],
    ['三千塊含料', 'price'],
    ['踢腳板 10 公分收平', 'method'],
    ['門片改內開', 'method'],
    ['  ', null],
  ])('%s is %s', (text, kind) => {
    expect(guessedKind(text)).toBe(kind)
  })
})

describe('the LINE text to the crew', () => {
  const agreement = { id: 1, kind: 'price' as const, text: '加一個迴路 3000', crewName: '阿明', agreedAt: '2026-12-10T06:00:00Z', toldAt: null }
  const visit = { caseName: '中正路老屋', trade: '水電', startsOn: '2026-12-14', endsOn: '2026-12-16' }

  it('repeats what was said and asks for one reply', () => {
    expect(phoneAgreementMessage(agreement, visit, new Date('2026-12-10T06:05:00Z'))).toBe('阿明師傅您好，剛剛電話講好：\n「中正路老屋」水電 12/14（一）～12/16（三）\n・加一個迴路 3000\n沒問題的話回我一聲，謝謝！')
  })

  it('says which day it was when sent later, and names no case for a talk about no visit', () => {
    expect(phoneAgreementMessage(agreement, null, new Date('2026-12-10T10:00:00Z'))).toContain('，今天電話講好：\n・加一個迴路 3000')
    expect(phoneAgreementMessage({ ...agreement, crewName: '' }, null, new Date('2026-12-24T10:00:00Z'))).toContain('師傅您好，12/10 電話講好：')
  })
})
