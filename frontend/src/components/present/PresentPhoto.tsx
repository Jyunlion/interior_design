import { thumbUrl } from '../../api/client.ts'

function PresentPhoto({ url, src = url, label }: { url: string; src?: string; label: string }) {
  return <img src={src} alt={label} draggable={false} style={{ backgroundImage: `url("${thumbUrl(url)}")` }} />
}

export default PresentPhoto
