import PhotoUploader, { type PhotoIdsChange } from '../PhotoUploader.tsx'
import SeenBy from '../SeenBy.tsx'
import PictureTiles from '../selections/PictureTiles.tsx'

type Props = {
  caseId: number
  photoIds: number[]
  onChange: (change: PhotoIdsChange) => void
  onPendingChange: (pending: number) => void
  persistKey?: string
}

function ChangePhotos(props: Props) {
  return (
    <section className="field" aria-label="現場照片">
      <span className="row">
        現場照片 <SeenBy who="client" />
      </span>
      <PhotoUploader camera startTiles={(onFiles) => <PictureTiles sideBySide onFiles={onFiles} />} {...props} />
    </section>
  )
}

export default ChangePhotos
