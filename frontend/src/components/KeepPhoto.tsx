import { Link } from 'react-router'
import { inspirationPath } from '../lib/inspirationPlaces.ts'
import type { KeptPhotos } from '../lib/useKeptPhotos.ts'
import '../styles/keep-photo.css'
import ErrorText from './ErrorText.tsx'

function Bookmark() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M6 3.5h12v17l-6-4.5-6 4.5z" />
    </svg>
  )
}

type Props = {
  kept: KeptPhotos
  photoId: number
  label: string
  room?: string
}

function KeepPhoto({ kept, photoId, label, room }: Props) {
  const id = kept.idOf(photoId)
  if (id !== undefined) {
    return (
      <Link className="keep-photo keep-photo--kept" to={inspirationPath(id)} aria-label={`看靈感圖庫裡的${label}`}>
        <Bookmark />
      </Link>
    )
  }
  return (
    <button type="button" className="keep-photo" aria-label={`存到靈感圖庫：${label}`} onClick={() => void kept.keep(photoId, room)}>
      <Bookmark />
    </button>
  )
}

export function KeepPhotoNotice({ kept: { last }, photoIds }: { kept: KeptPhotos; photoIds: number[] }) {
  if (!last || !photoIds.includes(last.photoId)) {
    return null
  }
  if (last.error) {
    return <ErrorText message={last.error} />
  }
  return (
    <p className="keep-photo-notice" role="status">
      ✓ 已存到靈感圖庫
      <Link to={inspirationPath(last.id)}>加標籤</Link>
    </p>
  )
}

export default KeepPhoto
