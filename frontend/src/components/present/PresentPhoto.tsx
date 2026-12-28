import DimensionedImage from '../DimensionedImage.tsx'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { photoId?: number; url: string; src?: string; label: string; onRatio?: (ratio: number) => void }

function PresentPhoto({ photoId, url, src = url, label, onRatio }: Props) {
  return <DimensionedImage photoId={photoId} src={src} alt={label} draggable={false} style={{ backgroundImage: `url("${thumbUrl(url)}")` }} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => naturalHeight > 0 && onRatio?.(naturalWidth / naturalHeight)} />
}

export default PresentPhoto
