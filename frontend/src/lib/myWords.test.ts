import { afterEach, describe, expect, it } from 'vitest'
import type { MessageStyle } from '../api/types.ts'
import { paymentMessage } from './payments.ts'
import { inStyle, rememberMessageStyle } from './keptStyle.ts'
import { linkBeforeClosing, toClient, toCrew, toVendor } from './myWords.ts'
import { messageWithLink, shareUrl } from './share.ts'
import { noStyle } from './messageStyle.ts'

const { client, crew, kinds } = noStyle
const mine: MessageStyle = {
  client: { ...client, hello: '哈囉', you: '你', opening: '最近好嗎？', closing: '木與光 小林' },
  crew: { ...crew, hello: '你好', title: '大哥', you: '你', closing: '辛苦了！' },
  kinds: { ...kinds, quote: { own: true, opening: '', closing: '慢慢看，不急' }, visit: { own: true, opening: '', closing: '' } },
}

afterEach(() => rememberMessageStyle(null))

describe('messages without a style', () => {
  it('greet the way they always did', () => {
    expect(toClient('王小姐', '報價好了')).toBe('王小姐您好，報價好了')
    expect(toClient(' ', '報價好了', 'quote')).toBe('您好，報價好了')
    expect(toCrew('阿明', '麻煩進場')).toBe('阿明師傅您好，麻煩進場')
    expect(toCrew('阿明 0912', '麻煩進場')).toBe('師傅您好，麻煩進場')
    expect(toCrew('', '麻煩報價', undefined, '')).toBe('您好，麻煩報價')
    expect(toVendor('大同建材', '想訂料')).toBe('大同建材您好，想訂料')
    expect(linkBeforeClosing('請看：', 'https://a')).toBe('請看：\nhttps://a')
  })

  it('read the same when only the empty style is stored', () => {
    rememberMessageStyle(noStyle)
    expect(toClient('王小姐', '請您看報價', 'quote')).toBe('王小姐您好，請您看報價')
    expect(toCrew('', '麻煩您進場', 'visit')).toBe('師傅您好，麻煩您進場')
  })
})

describe('messages in the designer’s own words', () => {
  it('greet, open, address and sign off the client', () => {
    rememberMessageStyle(mine)
    expect(toClient('王小姐', '請您看進度')).toBe('哈囉王小姐，最近好嗎？\n請你看進度\n木與光 小林')
    expect(toClient('', '請您看進度')).toBe('哈囉，最近好嗎？\n請你看進度\n木與光 小林')
  })

  it('keep what is quoted, like a case or button name', () => {
    rememberMessageStyle(mine)
    expect(toClient('', '「敬您小館」請您按「謝謝您」', 'quote')).toBe('哈囉，「敬您小館」請你按「謝謝您」\n慢慢看，不急')
  })

  it('call crews by the chosen title, but never a shop', () => {
    rememberMessageStyle(mine)
    expect(toCrew('阿明', '麻煩您補拍')).toBe('阿明大哥你好，麻煩你補拍\n辛苦了！')
    expect(toCrew('阿明師傅', '麻煩您補拍', 'visit')).toBe('阿明師傅你好，麻煩你補拍')
    expect(toCrew('', '補拍', 'visit')).toBe('大哥你好，補拍')
    expect(toCrew('', '報價', 'visit', '')).toBe('你好，報價')
    expect(toVendor('大同建材', '想訂料', 'visit')).toBe('大同建材你好，想訂料')
    rememberMessageStyle({ ...mine, crew: { ...crew, title: 'none' } })
    expect(toCrew('阿明', '補拍')).toBe('阿明您好，補拍')
    expect(toCrew('', '補拍')).toBe('您好，補拍')
  })

  it('stay polite when asking for money', () => {
    rememberMessageStyle(mine)
    const overdue = { name: '第二期', amount: 1000, paidAmount: 0, dueOn: '2026-12-01', status: 'overdue', requestedAt: '2026-11-20T02:00:00Z' } as const
    const message = paymentMessage({ name: '王宅', clientName: '王小姐' }, { ...overdue })
    expect(message).toContain('王小姐您好，最近好嗎？\n「王宅」第二期 NT$ 1,000')
    expect(message).toContain('想跟您確認一下')
    expect(message).not.toContain('你')
  })

  it('put the link before the sign-off', () => {
    rememberMessageStyle(mine)
    const url = shareUrl('abc')
    expect(messageWithLink(toClient('', '請看：', 'quote'), 'abc')).toBe(`哈囉，請看：\n${url}\n慢慢看，不急`)
    expect(messageWithLink(toCrew('', '請看：'), 'abc')).toBe(`大哥你好，請看：\n${url}\n辛苦了！`)
    expect(messageWithLink(toCrew('', '請看：', 'visit'), 'abc')).toBe(`大哥你好，請看：\n${url}`)
  })

  it('are kept for the next visit and dropped again', () => {
    rememberMessageStyle(mine)
    expect(JSON.parse(localStorage.getItem('message-style') ?? '')).toEqual(mine)
    rememberMessageStyle(undefined)
    expect(localStorage.getItem('message-style')).toBeNull()
  })

  it('can be tried without changing the real ones', () => {
    expect(inStyle(mine, () => toCrew('阿明', '好', 'visit'))).toBe('阿明大哥你好，好')
    expect(toCrew('阿明', '好', 'visit')).toBe('阿明師傅您好，好')
  })
})

describe('every message the designer sends', () => {
  const sources = import.meta.glob<string>(['./*.ts', '../components/**/*.tsx', '../pages/**/*.tsx', '!./*.test.ts', '!../**/*.test.tsx', '!../components/share/**'], { query: '?raw', import: 'default', eager: true })
  const greeters = ['./greeting.ts', './myWords.ts', './appFeatures.ts', './studioParts.ts', '../pages/SharePage.tsx', '../components/studio/WordingForm.tsx']
  const readsPastedGreetings = './crewQuoteWords.ts'

  it('gets its greeting from toClient, toCrew or toVendor', () => {
    const handMade = Object.entries(sources).filter(([path, source]) => !greeters.includes(path) && path !== readsPastedGreetings && /您好|crewGreeting/.test(source)).map(([path]) => path)
    expect(handMade).toEqual([])
  })
})
