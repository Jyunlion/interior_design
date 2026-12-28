import { afterEach, describe, expect, it } from 'vitest'
import type { AwayPlan } from '../api/types.ts'
import { awayClients, awayCrews, awayFollowUpLine, awayOtherClients, awayVendors, sortedPeriods } from './awayPlan.ts'
import { rememberMessageStyle } from './keptStyle.ts'
import { noStyle } from './messageStyle.ts'

const plan: AwayPlan = {
  id: 1,
  startsOn: '2027-01-07',
  endsOn: '2027-01-10',
  note: '帶爸媽去日本',
  crews: [
    { assignmentId: 5, caseId: 1, caseName: '王宅', trade: '木作', crewName: '阿木', from: '2027-01-07', to: '2027-01-08' },
    { assignmentId: 6, caseId: 2, caseName: '林宅', trade: '木作', crewName: '阿木', from: '2027-01-09', to: '2027-01-09' },
    { assignmentId: 7, caseId: 2, caseName: '林宅', trade: '油漆', crewName: '', from: '2027-01-09', to: '2027-01-09' },
  ],
  appointments: [
    { id: 3, caseId: 1, caseName: '王宅', clientName: '王小姐', startsOn: '2027-01-08', startsAt: '10:00', title: '丈量' },
    { id: 0, caseId: 0, intakeId: 9, caseName: '陳先生', clientName: '陳先生', startsOn: '2027-01-09', startsAt: '', title: '見面' },
  ],
  installments: [{ milestoneId: 21, caseId: 1, caseName: '王宅', clientName: '王小姐', name: '木作進場', amount: 250000, on: '2027-01-07', ready: false }],
  deliveries: [
    { orderId: 31, caseId: 1, caseName: '王宅', item: '磁磚', vendor: '冠軍建材', on: '2027-01-08' },
    { orderId: 32, caseId: 1, caseName: '王宅', item: '五金', vendor: '', on: '2027-01-09' },
  ],
  followUps: [{ kind: 'payment', id: 41, caseId: 2, caseName: '林宅', title: '第二期', on: '2027-01-08' }],
  otherClients: [],
  sent: [],
}

afterEach(() => rememberMessageStyle(null))

describe('誰要先知道那幾天不在', () => {
  it('同一案的約和請款合成一則給業主的訊息', () => {
    const [client, newcomer, ...rest] = awayClients(plan)
    expect(rest).toEqual([])
    expect(client).toMatchObject({ person: 'case:1', name: '王宅 業主' })
    expect(client.lines.map(({ text, to }) => [text, to])).toEqual([
      ['1/8（五） 10:00 丈量', '/cases/1?tab=schedule'],
      ['大約 1/7（四）可以請款：木作進場 NT$ 250,000', '/cases/1?tab=payments#payment-21'],
    ])
    expect(client.message).toBe(
      '王小姐您好，跟您說一聲，我 1/7（四）～1/10（日）不在，回訊息會比較慢。\n那幾天約好的要跟您改時間：\n・「王宅」1/8（五） 10:00 丈量\n再跟我說您哪天方便，1/11（一）之後都可以。\n「王宅」的「木作進場」NT$ 250,000，我1/11（一）回來再傳請款給您。',
    )
    expect(newcomer).toMatchObject({ person: 'intake:9', name: '新客 陳先生' })
    expect(newcomer.message).toContain('・1/9（六） 見面')
  })

  it('同一位師傅的幾個工地合成一則，沒填名字的分開', () => {
    const [crew, unnamed] = awayCrews(plan)
    expect(crew).toMatchObject({ person: 'crew:阿木', name: '阿木' })
    expect(crew.message).toBe(
      '阿木師傅您好，跟您說一聲，我 1/7（四）～1/10（日）不在，工地照排好的日子做：\n・「王宅」木作 1/7（四）～1/8（五）\n・「林宅」木作 1/9（六）\n有狀況先傳 LINE 和照片給我，急的請直接打電話。',
    )
    expect(unnamed).toMatchObject({ person: 'visit:7', name: '油漆（未填師傅）' })
  })

  it('廠商請先確認誰收貨，沒填廠商的只列出來', () => {
    const [vendor, unnamed] = awayVendors(plan)
    expect(vendor.person).toBe('vendor:冠軍建材')
    expect(vendor.message).toContain('・「王宅」磁磚 1/8（五）\n我沒辦法到現場點收')
    expect(unnamed).toMatchObject({ name: '未填廠商', message: '' })
  })

  it('用設計師自己的語氣，而且不會寫出私人備註', () => {
    rememberMessageStyle({ ...noStyle, client: { ...noStyle.client, hello: '哈囉', you: '你', closing: '小林' }, crew: { ...noStyle.crew, title: '大哥' } })
    const [client] = awayClients(plan)
    expect(client.message).toMatch(/^哈囉王小姐，跟你說一聲/)
    expect(client.message).toMatch(/\n小林$/)
    expect(awayCrews(plan)[0].message).toMatch(/^阿木大哥/)
    expect([...awayClients(plan), ...awayCrews(plan), ...awayVendors(plan)].some(({ message }) => message.includes('日本'))).toBe(false)
  })

  it('到期的事點了到那一案', () => {
    expect(awayFollowUpLine({ ...plan.followUps[0], kind: 'todo', title: '叫料' }).to).toBe('/cases/2#case-todos')
    expect(awayFollowUpLine(plan.followUps[0])).toMatchObject({ text: '1/8（五） 林宅・付款期限：第二期', to: '/cases/2?tab=payments#payment-41' })
  })

  it('接下來的由近到遠，過去的由新到舊', () => {
    const period = (id: number, startsOn: string, endsOn: string) => ({ id, startsOn, endsOn, note: '' })
    const { ahead, past } = sortedPeriods([period(1, '2027-03-01', '2027-03-02'), period(2, '2027-01-05', '2027-01-08'), period(3, '2026-10-01', '2026-10-01'), period(4, '2026-12-01', '2026-12-01')], '2027-01-08')
    expect(ahead.map(({ id }) => id)).toEqual([2, 1])
    expect(past.map(({ id }) => id)).toEqual([4, 3])
  })

  it('沒有約的業主說的是回覆會慢，不說要改時間', () => {
    const [other] = awayOtherClients({ ...plan, otherClients: [{ caseId: 4, caseName: '周宅', clientName: '周小姐' }] })
    expect(other).toMatchObject({ person: 'case:4', name: '周宅 業主', lines: [] })
    expect(other.message).toContain('回訊息會比較慢')
    expect(other.message).not.toContain('日本')
    expect(other.message).not.toMatch(/改時間|改期/)
  })
})
