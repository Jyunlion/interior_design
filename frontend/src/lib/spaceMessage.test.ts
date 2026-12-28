import { describe, expect, it } from 'vitest'
import type { SpaceChoice, SpaceSheet } from '../api/types.ts'
import { cabinetOf, caseSpacesOf, doorOf, airconOf, finishOf, itemOf, needOf, outletOf, room, spaceOf } from '../test/spaces.ts'
import { spaceMessage } from './spaceMessage.ts'
import { spacesAround, viewSpace } from './spaceSheet.ts'

const choiceOf = (id: number, item: string, status: SpaceChoice['status'], change: Partial<SpaceChoice> = {}): SpaceChoice => ({ id, location: '主臥', item, spec: '', trade: '', options: 1, status, photoIds: [], ...change })

function messageFor(sheet: SpaceSheet, choices: SpaceChoice[] = []) {
  const found = caseSpacesOf([sheet], { choices })
  return spaceMessage(found, viewSpace(7, spacesAround(found), sheet))
}

describe('spaceMessage', () => {
  it('tells the client what is settled, what they decide and what is still being sorted out', () => {
    const sheet = spaceOf('主臥', {
      rooms: [room('主臥')],
      surfaces: [finishOf(1, '主臥', 'floor', { selectionId: 11 }), finishOf(2, '主臥', 'wall', { selectionId: 12 }), finishOf(3, '主臥', 'skirting', { skipped: true })],
      choices: [13, 14],
      cabinets: [cabinetOf(1, '衣櫃', 240), cabinetOf(2, '床頭櫃', null)],
      outlets: [outletOf(1, '床頭', 60), outletOf(2, '書桌', null)],
      items: [itemOf(1, '電視', true, ['width', 'depth', 'height'])],
      needs: [needOf(1, '要放跑步機'), needOf(2, '要全暗窗簾', { status: 'planned' }), needOf(3, '想要浴缸', { status: 'skipped', skipReason: '樓板載重不夠' }), needOf(4, '家裡有貓', { priority: 'fact' })],
    })
    const choices = [
      choiceOf(11, '地板', 'confirmed', { spec: '超耐磨木地板 灰橡' }),
      choiceOf(12, '牆面', 'waiting', { options: 3 }),
      choiceOf(13, '主燈', 'rejected'),
      choiceOf(14, '窗簾', 'unsigned', { spec: '蜂巢簾' }),
    ]
    expect(messageFor(sheet, choices)).toBe(
      [
        '陳小姐您好，「陳宅」主臥目前的狀況：',
        '已經定的\n・地板：超耐磨木地板 灰橡\n・踢腳：不做\n・衣櫃：寬 240 × 深 60 × 高 80 cm\n・插座開關：床頭\n・要全暗窗簾',
        '要請您決定的\n・牆面：3 款讓您選\n・窗簾：蜂巢簾（等您確認變更）\n・電視的尺寸',
        '還在整理的\n・天花\n・主燈（再找別款給您看）\n・床頭櫃的尺寸\n・書桌的插座高度\n・要放跑步機',
      ].join('\n\n'),
    )
  })

  it('tells the size and the swing of a door, and what is missing on another', () => {
    const sheet = spaceOf('主臥', { doors: [doorOf(1, '房間門', '往內推，鉸鏈在左'), doorOf(2, '推拉門', '', { place: '更衣室', opening: '推拉' }), doorOf(3, '業主想加', '', { place: '想要紗門' })] })
    expect(messageFor(sheet)).toContain('已經定的\n・房間門：寬 90 × 高 210 cm，單開，往內推，鉸鏈在左')
    expect(messageFor(sheet)).toContain('・更衣室的開向\n・想加的門：想要紗門')
  })

  it('tells the size and the place of an air conditioner, and what is missing on another', () => {
    const sheet = spaceOf('主臥', { aircons: [airconOf(1, '壁掛式', 3600), airconOf(2, '吊隱式', null, { place: '更衣室', power: '' }), airconOf(3, '業主想加', null, { place: '書桌很熱' })] })
    expect(messageFor(sheet)).toContain('已經定的\n・壁掛式冷氣：3.6 kW，裝在床尾上方，室外機在後陽台・自然排水・220V 專用迴路')
    expect(messageFor(sheet)).toContain('・吊隱式冷氣的大小、電源\n・想加的冷氣：書桌很熱')
  })

  it('leaves out prices, defects and quote lines', () => {
    const sheet = spaceOf('主臥', {
      surfaces: [finishOf(1, '主臥', 'wall', { material: '乳膠漆 每坪 NT$ 1,200' })],
      quoteLines: [{ trade: '木作', name: '衣櫃', unit: '式', quantityMilli: 1000, unitPrice: 88000, brandModel: '', amount: 88000 }],
      punches: [{ description: '門片刮傷' }] as SpaceSheet['punches'],
    })
    const message = messageFor(sheet)
    expect(message).toContain('・牆面：乳膠漆')
    expect(message).not.toMatch(/1,200|NT|88|刮傷|衣櫃/)
  })

  it('has nothing to send for an empty space or for records without a space', () => {
    expect(messageFor(spaceOf('書房'))).toBe('')
    expect(messageFor(spaceOf('未分空間', { kind: 'unplaced', needs: [needOf(1, '要放跑步機')] }))).toBe('')
  })
})
