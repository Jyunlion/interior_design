import '../styles/picture-tiles.css'
import TileIcon from './TileIcon.tsx'

function CameraTile({ label = '拍照或選照片', shape = 'camera' }: { label?: string; shape?: 'camera' | 'album' }) {
  return (
    <>
      <TileIcon shape={shape} />
      {label}
    </>
  )
}

export default CameraTile
