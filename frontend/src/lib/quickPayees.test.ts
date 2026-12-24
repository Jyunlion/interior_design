import { describe, expect, it } from 'vitest'
import type { CrewContact } from '../api/types.ts'
import { quickPayees } from './quickPayees.ts'

const contact = (name: string): CrewContact => ({ id: 1, name, trades: ['木作'], phone: '', lineId: '', note: '', aliases: [] }) as unknown as CrewContact
const usual = (...names: string[]) => names.map((payee) => ({ payee, trade: '', times: 2 }))

describe('who was paid', () => {
  it('starts with the common shops when nothing is known', () => {
    expect(quickPayees({ onSite: [], inCase: [], usual: [], contacts: [] })).toEqual(['五金行', '建材行', '水電材料行', '燈具行'])
  })

  it('puts the crew on site first, then shops used before, and leaves out a common shop already known by name', () => {
    expect(quickPayees({ onSite: ['阿木'], inCase: ['順發五金行'], usual: usual('阿明', '大同建材', '順發五金行'), contacts: [contact('阿木'), contact('阿明')] })).toEqual([
      '阿木', '阿明', '順發五金行', '大同建材', '建材行', '水電材料行', '燈具行',
    ])
  })

  it('puts shops before crews when nobody is on site today', () => {
    expect(quickPayees({ onSite: [], inCase: [], usual: usual('阿明', '大同建材'), contacts: [contact('阿明')] }).slice(0, 2)).toEqual(['大同建材', '阿明'])
  })
})
