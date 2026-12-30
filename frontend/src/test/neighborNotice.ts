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
    { key: '拆除', trade: '拆除', workDays: 5, on: true, days: 0, ranges: [{ from: '2099-01-05', to: '2099-01-09' }], dates: ['2099-01-05', '2099-01-06', '2099-01-07', '2099-01-08', '2099-01-09'] },
    { key: '水電', trade: '水電', workDays: 8, on: true, days: 3, ranges: [{ from: '2099-01-12', to: '2099-01-14' }], dates: ['2099-01-12', '2099-01-13', '2099-01-14', '2099-01-15', '2099-01-16', '2099-01-17', '2099-01-19', '2099-01-20'] },
    { key: '油漆', trade: '油漆', workDays: 6, on: false, days: 0, ranges: [], dates: ['2099-03-02', '2099-03-03', '2099-03-04', '2099-03-05', '2099-03-06', '2099-03-07'] },
  ],
  sundayTrades: [],
  place: '5樓',
  places: ['5樓', 'A棟5樓'],
  contactName: '木光設計',
  contactPhone: '02-27001234',
}
