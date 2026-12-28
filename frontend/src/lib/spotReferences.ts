import type { PhotoSpot } from '../api/types.ts'
import type { Reference } from '../components/spots/CameraView.tsx'
import { photoDay } from './photoSpots.ts'
import { photoUrl } from '../api/fileUrls.ts'

export function referencesOf({ photos }: PhotoSpot, today: string): Reference[] {
  const first = photos[0]
  const last = photos.at(-1)
  if (!first || !last) {
    return []
  }
  const asReference = (label: string, photo: typeof first): Reference => ({ label, url: photoUrl(photo.id), day: photoDay(photo, today) })
  return first === last ? [asReference('第一張', first)] : [asReference('上一張', last), asReference('第一張', first)]
}
