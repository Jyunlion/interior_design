import type { Portfolio, PortfolioLink, PortfolioShare, PortfolioSource, PortfolioWork } from '../api/types.ts'
import { completeStudio } from './studio.ts'

export function portfolioWork(id: number, given: Partial<PortfolioWork> = {}): PortfolioWork {
  return {
    id,
    title: `作品${id}`,
    styles: ['nordic'],
    areaPing: 28,
    district: '台北市信義區',
    story: '',
    caseId: 7,
    caseName: '王宅',
    coverPhotoId: id * 10,
    items: [{ photoId: id * 10, space: '客廳', casePhotoId: id * 100 }],
    consent: { state: 'agreed', by: '王小姐', on: '2026-12-01', how: 'feedback' },
    published: true,
    visible: true,
    updatedAt: '2026-12-10T02:00:00Z',
    ...given,
  }
}

export function portfolioLink(id: number, given: Partial<PortfolioLink> = {}): PortfolioLink {
  return { id, token: `tok${id}`, workIds: [], updatedAt: '2026-12-10T02:00:00Z', lastOpenedAt: null, openCount: 0, ...given }
}

export function portfolioOf(works: PortfolioWork[], given: Partial<Portfolio> = {}): Portfolio {
  return { works, limit: 40, photoLimit: 30, link: null, sends: [], ...given }
}

export function portfolioSource(given: Partial<PortfolioSource> = {}): PortfolioSource {
  return {
    caseId: 7,
    caseName: '王宅',
    consent: { state: 'agreed', by: '王小姐', on: '2026-12-01', how: 'feedback' },
    areaPing: 28,
    district: '台北市信義區',
    photos: [
      { id: 101, source: 'site_log', label: '施工日誌', takenOn: '2026-10-02' },
      { id: 102, source: 'site_log', label: '施工日誌', takenOn: '2026-12-01' },
      { id: 103, source: 'site_log', label: '施工日誌', takenOn: '2026-12-01' },
    ],
    suggested: [
      { casePhotoId: 102, beforeCasePhotoId: 101, space: '客廳' },
      { casePhotoId: 103, space: '' },
    ],
    works: [],
    worth: true,
    ...given,
  }
}

export function portfolioShare(given: Partial<PortfolioShare> = {}): PortfolioShare {
  return {
    kind: 'portfolio',
    studio: { ...completeStudio, name: '光合設計', phone: '02-2345 6789' },
    works: [
      { id: 1, title: '留給餐桌的光', styles: ['nordic'], areaPing: 28, district: '台北市信義區', story: '餐桌有了窗。', coverPhotoId: 11, items: [{ photoId: 11, beforePhotoId: 12, space: '客廳' }, { photoId: 13, space: '主臥' }] },
      { id: 2, title: '老屋的新浴室', styles: [], coverPhotoId: 21, items: [{ photoId: 21, space: '' }] },
    ],
    ...given,
  }
}
