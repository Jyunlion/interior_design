import CameraTiles, { TileIcon } from '../CameraTiles.tsx'

type Props = { onFiles: (files: File[]) => void; onMaterials: () => void; onInspirations: () => void }

function PictureTiles({ onFiles, onMaterials, onInspirations }: Props) {
  return (
    <div className="picture-tiles" role="group" aria-label="先放照片">
      <CameraTiles onFiles={onFiles} />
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
