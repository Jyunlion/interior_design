import type { ProposalItem, ProposalSection } from '../api/types.ts'

type Captioned = Pick<ProposalItem, 'title' | 'spec'>

const genericTitle = /^(參考|示意|情境)?(圖|圖片|照片|相片)\s*\d*$/

export function isGenericTitle(title: string): boolean {
  return genericTitle.test(title)
}

function repeatedTitle({ items }: { items: Captioned[] }): string {
  const [first] = items
  return items.length > 1 && first.title && items.every(({ title, spec }) => title === first.title && !spec) ? first.title : ''
}

export function sharedCaption(section: Pick<ProposalSection, 'items'>): string {
  const title = repeatedTitle(section)
  return title && `${title} ${section.items.length} 張`
}

export function captionOf({ title, spec }: Captioned, section: { items: Captioned[] }): { title: string; spec: string } {
  return { title: isGenericTitle(title) || repeatedTitle(section) ? '' : title, spec }
}
