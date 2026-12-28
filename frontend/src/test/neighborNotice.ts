import type { NeighborNotice } from '../api/types.ts'

export const neighborNotice: NeighborNotice = {
  key: 'k1',
  ended: false,
  missing: [],
  from: '2099-01-05',
  to: '2099-03-20',
  workHours: '09:00–17:00',
  workCalendar: { offWeekdays: [0], offDates: [{ date: '2099-01-01', reason: '元旦' }] },
  noise: [
    { key: '拆除', trade: '拆除', workDays: 5, on: true, days: 0, ranges: [{ from: '2099-01-05', to: '2099-01-09' }] },
    { key: '水電', trade: '水電', workDays: 8, on: true, days: 3, ranges: [{ from: '2099-01-12', to: '2099-01-14' }] },
    { key: '油漆', trade: '油漆', workDays: 6, on: false, days: 0, ranges: [] },
  ],
  sundayTrades: [],
  place: '5樓',
  places: ['5樓', 'A棟5樓'],
  contactName: '木光設計',
  contactPhone: '02-27001234',
}
