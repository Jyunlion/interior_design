import CameraTile from '../CameraTile.tsx'
import PhotoUploader, { type PhotoIdsChange } from '../PhotoUploader.tsx'
import SeenBy from '../SeenBy.tsx'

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
      <PhotoUploader camera firstTile={<CameraTile label="拍照" />} albumTile={<CameraTile label="從相簿選" shape="album" />} {...props} />
    </section>
  )
}

export default ChangePhotos
