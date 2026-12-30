import { photoUrl, thumbUrl } from '../api/fileUrls.ts'
import { colorInText } from '../lib/colorNames.ts'
import { type FinishView, finishText } from '../lib/surfaces.ts'

const undecided: FinishView['state'][] = ['unchosen', 'waiting', 'rejected']

function SurfaceSwatch({ view, className }: { view: FinishView; className: string }) {
  if (undecided.includes(view.state)) {
    return <span className={`${className} surface-swatch surface-swatch--open`} aria-hidden="true" />
  }
  if (view.state === 'skipped' || view.state === 'covered') {
    return <span className={`${className} surface-swatch surface-swatch--none`} aria-hidden="true" />
  }
  if (view.choice?.photoId) {
    return <img className={`${className} surface-swatch`} src={thumbUrl(photoUrl(view.choice.photoId))} alt="" loading="lazy" decoding="async" />
  }
  const color = colorInText(finishText(view))
  return <span className={`${className} surface-swatch${color ? '' : ' surface-swatch--plain'}`} style={color ? { background: color } : undefined} aria-hidden="true" />
}

export default SurfaceSwatch
