import type { SpreadPhoto } from './proposalSpread.ts'

export function viewerPhoto(photoId: number, label: string, place: string, title = '', spec = ''): SpreadPhoto {
  return { item: { id: photoId, photoId, title: '', spec: '', reaction: '' }, label, title, spec, place }
}
