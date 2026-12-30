import { chosenBy } from '../lib/chosenFiles.ts'
import '../styles/picture-tiles.css'
import TileIcon from './TileIcon.tsx'

function CameraTile({ onFiles }: { onFiles: (files: File[]) => void }) {
  return (
    <label className="picture-tile picture-tile--camera">
      <TileIcon shape="camera" />
      拍照或選照片
      <input className="visually-hidden" type="file" accept="image/*" multiple onChange={chosenBy(onFiles)} />
    </label>
  )
}

export default CameraTile
