import type { Case, SiteWallDesk, SiteWallTrade } from '../api/types.ts'

export function wallTrade(trade: string, id: number, startsOn: string, endsOn: string, more: Partial<SiteWallTrade> = {}): SiteWallTrade {
  return { trade, visits: [{ id, startsOn, endsOn, done: false }], standards: [], outlets: [], cabinets: [], lights: [], doors: [], aircons: [], outletsOpen: false, cabinetsOpen: false, lightsOpen: false, doorsOpen: false, airconsOpen: false, ...more }
}

export const wallDesk: SiteWallDesk = {
  case: { id: 7, name: '大安林宅', clientName: '林雅婷', address: '台北市大安區和平東路 1 號', acceptedAt: null, archivedAt: null } as Case,
  studio: { name: '木光設計', phone: '0912345678', lineId: 'wood' },
  workHours: '09:00–17:00',
  workCalendar: { offWeekdays: [0], offDates: [{ date: '2099-01-01', reason: '元旦' }] },
  notes: [{ text: '搬料走貨梯' }, { text: '大門密碼 1234#', private: 'code' }, { text: '林小姐早上在家', private: 'client' }],
  trades: [
    wallTrade('水電', 11, '2098-12-29', '2099-01-02', {
      standards: ['開關離地 120 公分'],
      outlets: [{ id: 5, space: '客廳', kind: '雙插', quantity: 2, heightCm: 30, purpose: '電視櫃', note: '' } as SiteWallTrade['outlets'][number]],
      cabinetsOpen: true,
    }),
    wallTrade('木作', 12, '2099-01-05', '2099-01-05'),
  ],
  drawings: [],
  link: { token: 'tok', stopped: false },
}
