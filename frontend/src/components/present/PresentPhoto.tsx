import { thumbUrl } from '../../api/client.ts'

type Props = { url: string; src?: string; label: string; onRatio?: (ratio: number) => void }

function PresentPhoto({ url, src = url, label, onRatio }: Props) {
  return <img src={src} alt={label} draggable={false} style={{ backgroundImage: `url("${thumbUrl(url)}")` }} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => naturalHeight > 0 && onRatio?.(naturalWidth / naturalHeight)} />
}

export default PresentPhoto
