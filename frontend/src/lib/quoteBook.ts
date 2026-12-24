import type { LineItemView, QuoteBook, QuoteSample } from '../api/types.ts'
import { runningTotals, tapeRatio } from './format.ts'
import { foldText } from './clientList.ts'
import { clientPhotoCaption } from './progressPhotos.ts'
import type { SpreadPhoto } from './proposalSpread.ts'
import { spaceLabel } from './itemSpaces.ts'

export const itemsShownOpen = 10

const leftOut = /不含|不包|不在.{0,6}(報價|範圍)|未含|另計|另外計|另報|自備|自購|業主提供|業主負擔/

export type TapeCut = { start: number; length: number }

export function tapeCuts(subtotals: number[]): TapeCut[] {
  const lengths = subtotals.map((subtotal) => Math.max(subtotal, 0))
  const ends = runningTotals(lengths)
  const whole = ends.at(-1) ?? 0
  return lengths.map((length, index) => ({ start: tapeRatio(ends[index] - length, whole), length: tapeRatio(length, whole) }))
}

export function leftOutNotes(items: LineItemView[]): string[] {
  return items.flatMap((item) => {
    const said = [item.brandModel, item.note].filter((text) => leftOut.test(text))
    return said.length > 0 || leftOut.test(item.name) ? [[item.name, ...said].join('：')] : []
  })
}

export function samplesOf(space: string, samples: QuoteSample[]): QuoteSample[] {
  return samples.filter((sample) => foldText(spaceLabel(sample.space)) === foldText(space))
}

const sampleNotes: Record<QuoteSample['state'], string> = { scheme: '您選的方案', agreed: '您選的', proposed: '還沒選定' }

export function sampleNote({ state }: QuoteSample): string {
  return sampleNotes[state]
}

export function sampleLabel({ state, name }: QuoteSample): string {
  return state === 'scheme' ? `您選的「${name}」` : name
}

function pictured(photoId: number, place: string, title: string, spec: string): SpreadPhoto {
  return { item: { id: photoId, photoId, title, spec, reaction: '' }, label: title || place, title, spec, place }
}

export function bookPhotos({ photo, samples = [] }: QuoteBook): SpreadPhoto[] {
  const cover = photo ? [pictured(photo.id, clientPhotoCaption(photo) || '您的新家', '', '')] : []
  const others = samples.filter(({ photoId }) => photoId !== photo?.id)
  return [...cover, ...others.map((sample) => pictured(sample.photoId, spaceLabel(sample.space), sampleLabel(sample), sample.state === 'scheme' ? '' : [sample.spec, sampleNote(sample)].filter(Boolean).join('　')))]
}
