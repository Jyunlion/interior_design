import '../../styles/picture-tiles.css'
import { chosenBy } from '../../lib/chosenFiles.ts'
import TileIcon from '../TileIcon.tsx'

type Props = {
  onFiles: (files: File[]) => void
  onMaterials?: () => void
  onInspirations?: () => void
  sideBySide?: boolean
}

function PictureTiles({ onFiles, onMaterials, onInspirations, sideBySide = false }: Props) {
  const choose = chosenBy(onFiles)
  return (
    <div className={sideBySide ? 'picture-tiles picture-tiles--pair' : 'picture-tiles'} role="group" aria-label="先放照片">
      <label className="picture-tile picture-tile--camera">
        <TileIcon shape="camera" />
        拍照
        <input className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={choose} />
      </label>
      <label className="picture-tile">
        <TileIcon shape="album" />
        從相簿選
        <input className="visually-hidden" type="file" accept="image/*" multiple onChange={choose} />
      </label>
      {onMaterials && (
        <button type="button" className="picture-tile" onClick={onMaterials}>
          <TileIcon shape="materials" />
          從材料庫帶入
        </button>
      )}
      {onInspirations && (
        <button type="button" className="picture-tile" onClick={onInspirations}>
          <TileIcon shape="inspirations" />
          從靈感圖庫挑
        </button>
      )}
    </div>
  )
}

export default PictureTiles
