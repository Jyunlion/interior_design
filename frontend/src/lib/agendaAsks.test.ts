import { expect, it } from 'vitest'
import type { AgendaLine } from '../api/types.ts'
import { agendaAsks, agendaMessage } from './agendaAsks.ts'

const line = (change: Partial<AgendaLine>): AgendaLine => ({ key: 'k', kind: 'own', title: '沙發', crew: null, forClient: true, outcome: '', decision: '', picked: true, ...change })
const material = (title: string, change: Partial<AgendaLine> = {}) => line({ kind: 'selections', title, gap: { kind: 'selections', sent: true }, token: 'abc', ...change })

it('asks the client in sentences and puts the same question in one line with its link', () => {
  const asks = agendaAsks([
    material('客浴 壁磚'),
    line({ kind: 'outlets', title: '開關插座表', gap: { kind: 'outlets' } }),
    material('主浴 地磚'),
    line({ kind: 'sizes', title: '家電家具尺寸：冰箱、洗衣機', gap: { kind: 'sizes', names: ['冰箱', '洗衣機'] } }),
    line({ kind: 'request', title: '主浴：想加暖風機' }),
    line({ kind: 'request', source: 'quote', title: '報價單：插座能不能多一組' }),
    line({ title: '沙發要不要換' }),
  ])
  expect(asks).toEqual([
    { text: '請先看看照片，想一下喜歡哪一款：客浴的壁磚、主浴的地磚', link: 'http://localhost:3000/s/abc' },
    { text: '一起看插座和開關夠不夠用、位置順不順手', link: '' },
    { text: '請先量好家電家具的尺寸：冰箱、洗衣機', link: '' },
    { text: '您想調整的地方：主浴：想加暖風機', link: '' },
    { text: '您問的報價單問題：插座能不能多一組', link: '' },
    { text: '沙發要不要換', link: '' },
  ])
})

it('never uses the names of her own screens, statuses or crews', () => {
  const crew = { assignmentId: 1, trade: '水電', startsOn: '2026-12-28' }
  const kinds: AgendaLine['kind'][] = ['needs', 'outlets', 'cabinets', 'sizes', 'quote', 'change_orders', 'proposal', 'drawings', 'design_agreement', 'need', 'selections']
  const text = agendaAsks(kinds.flatMap((kind) => [line({ kind, title: '客廳 沙發', crew }), line({ kind, title: '客廳 沙發', crew, token: 't' })])).map((ask) => ask.text).join('\n')
  expect(text).not.toMatch(/開關插座表|櫃體表|還沒|水電|進場|NT/)
  expect(agendaAsks([material('客浴 壁磚的價差', { gap: { kind: 'selection_price' }, token: undefined })])[0].text).toBe('選好的建材，跟您說明加減的價錢：客浴的壁磚')
})

it('opens with the meeting time and ends with an invitation to add', () => {
  const next = { title: '選材', startsOn: '2026-12-24', startsAt: '14:00' }
  const asks = [{ text: '沙發要不要換', link: '' }, { text: '看圖面', link: 'https://x/s/1' }]
  expect(agendaMessage({ name: '王宅', clientName: '林太太' }, next, asks, '2026-12-23')).toBe('林太太您好，「王宅」明天 12/24（四） 14:00 見面想跟您談這幾件事：\n1. 沙發要不要換\n2. 看圖面\nhttps://x/s/1\n您有別的想談，直接回我就好。')
  expect(agendaMessage({ name: '王宅', clientName: '' }, null, asks, '2026-12-23')).toContain('「王宅」這次見面想跟您談')
})
