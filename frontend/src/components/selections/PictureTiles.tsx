import type { ChangeEvent } from 'react'
import '../../styles/picture-tiles.css'
import TileIcon from '../TileIcon.tsx'

type Props = { onFiles: (files: File[]) => void; onMaterials: () => void; onInspirations: () => void }

function PictureTiles({ onFiles, onMaterials, onInspirations }: Props) {
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    if (files.length > 0) {
      onFiles(files)
    }
  }

  return (
    <div className="picture-tiles" role="group" aria-label="先放照片">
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
      <button type="button" className="picture-tile" onClick={onMaterials}>
        <TileIcon shape="materials" />
        從材料庫帶入
      </button>
      <button type="button" className="picture-tile" onClick={onInspirations}>
        <TileIcon shape="inspirations" />
        從靈感圖庫挑
      </button>
    </div>
  )
}

export default PictureTiles
