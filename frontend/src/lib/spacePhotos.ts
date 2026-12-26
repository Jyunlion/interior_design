import type { SpaceSheet } from '../api/types.ts'
import { isGenericTitle } from './proposalCaptions.ts'
import type { SpreadPhoto } from './proposalSpread.ts'
import { formatDay } from './dateText.ts'

function asPhoto(photoId: number, label: string, place: string, { title = '', spec = '' } = {}): SpreadPhoto {
  return { item: { id: photoId, photoId, title, spec, reaction: '' }, label, title, spec, place }
}

export function boardPhotos({ name, boards }: Pick<SpaceSheet, 'name' | 'boards'>): SpreadPhoto[] {
  return boards.flatMap((board) => board.items.map((item, index) => {
    const title = isGenericTitle(item.title) ? '' : item.title
    return asPhoto(item.photoId, title || `${name}提案照片 ${index + 1}`, `${board.title}・${board.option}`, { title, spec: item.spec })
  }))
}

export function sitePhotos({ name, sitePhotos: photos }: Pick<SpaceSheet, 'name' | 'sitePhotos'>): SpreadPhoto[] {
  return photos.map(({ id, takenOn, summary }) => asPhoto(id, `${name}現場 ${formatDay(takenOn)}`, name, { title: formatDay(takenOn), spec: summary }))
}
