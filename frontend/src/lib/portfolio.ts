import type { PortfolioAgreedHow, PortfolioAgreementInput, PortfolioConsent, PortfolioLink, PortfolioWork, ProposalOption, SharedPortfolioWork } from '../api/types.ts'
import type { SpreadPhoto } from './proposalSpread.ts'
import { formatDate, formatShortDate, formatShortDateTime, todayInTaipei } from './format.ts'
import { styleOptions } from './intakeLifestyle.ts'
import { toClient } from './myWords.ts'

export const agreedWays: { key: PortfolioAgreedHow; label: string }[] = [
  { key: 'line', label: 'LINE' },
  { key: 'in_person', label: '當面說' },
  { key: 'phone', label: '電話' },
  { key: 'written', label: '書面' },
]

export const blankAgreement = (): PortfolioAgreementInput => ({ agreedBy: '', agreedOn: todayInTaipei(), agreedHow: '' })

export function consentText({ state, by, on, how }: PortfolioConsent): string {
  if (state === 'unknown') {
    return '還沒有業主同意公開的紀錄'
  }
  const day = on ? formatDate(on) : ''
  if (state === 'agreed') {
    const way = how === 'feedback' ? '業主回饋' : (agreedWays.find(({ key }) => key === how)?.label ?? '')
    return `${by || '業主'}同意公開（${[day, way].filter(Boolean).join('，')}）`
  }
  return `${day} ${state === 'declined' ? '業主不同意公開' : '業主收回同意'}`.trim()
}

export function workStatus({ visible, published, consent }: Pick<PortfolioWork, 'visible' | 'published' | 'consent'>): { text: string; badge: string } {
  if (visible) {
    return { text: '公開中', badge: 'confirmed' }
  }
  if (consent.state === 'declined' || consent.state === 'withdrawn') {
    return { text: '業主不同意', badge: 'overdue' }
  }
  return published ? { text: '已下架', badge: 'warning' } : { text: '草稿', badge: 'draft' }
}

export function workFacts({ areaPing, styles, district }: Pick<SharedPortfolioWork, 'areaPing' | 'styles' | 'district'>): string[] {
  return [areaPing ? `${areaPing} 坪` : '', ...styleOptions.filter(({ key }) => styles.includes(key)).map(({ label }) => label), district ?? ''].filter(Boolean)
}

export function seenText({ openCount, lastOpenedAt }: Pick<PortfolioLink, 'openCount' | 'lastOpenedAt'>): string {
  return lastOpenedAt ? `看過 ${openCount} 次，${formatShortDateTime(lastOpenedAt)}` : '還沒打開'
}

export function sentText(link: Pick<PortfolioLink, 'openCount' | 'lastOpenedAt' | 'updatedAt'>): string {
  return link.lastOpenedAt ? `作品集${seenText(link)}` : `作品集 ${formatShortDate(link.updatedAt)} 傳過，還沒打開`
}

export function portfolioMessage(name: string, asksNeeds: boolean, sentBefore = false): string {
  return toClient(name, [sentBefore ? '再傳一次我們的作品集，有空可以看看：' : '這是我們做過的作品，給您參考：', asksNeeds ? '看完有喜歡的感覺，頁面最下面可以直接填您家的需求。' : ''].filter(Boolean).join('\n'))
}

export type ComparedPhoto = { photoId: number; beforePhotoId: number; space: string }

export function comparedPhotos({ items }: SharedPortfolioWork): ComparedPhoto[] {
  return items.flatMap(({ photoId, beforePhotoId, space = '' }) => (beforePhotoId ? [{ photoId, beforePhotoId, space }] : []))
}

export function workBoard({ items }: SharedPortfolioWork): ProposalOption {
  const plain = items.filter(({ beforePhotoId, isBefore }) => !beforePhotoId && !isBefore)
  const spaces = [...new Set(plain.map(({ space = '' }) => space))]
  const ordered = [...spaces.filter(Boolean), ...spaces.filter((space) => !space)]
  return {
    id: 0,
    name: '',
    description: '',
    chosen: false,
    sections: ordered.map((space, index) => ({
      id: index + 1,
      name: space,
      description: '',
      colors: [],
      items: plain.filter((item) => (item.space ?? '') === space).map(({ photoId }) => ({ id: photoId, photoId, title: '', spec: '', reaction: '' as const })),
    })),
  }
}

export function earlierPhotos({ items }: SharedPortfolioWork): SpreadPhoto[] {
  return items
    .filter(({ isBefore }) => isBefore)
    .map(({ photoId, space = '' }) => {
      const title = [space, '施工前'].filter(Boolean).join(' ')
      return { item: { id: photoId, photoId, title, spec: '', reaction: '' }, label: title, title, spec: '', place: '施工前' }
    })
}

export function openingPhoto(work: SharedPortfolioWork): number {
  return work.items.find(({ photoId, isBefore }) => photoId !== work.coverPhotoId && !isBefore)?.photoId ?? work.coverPhotoId
}
