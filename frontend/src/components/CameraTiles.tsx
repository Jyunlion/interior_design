import type { ChangeEvent } from 'react'
import '../styles/picture-tiles.css'

const shapes = {
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  album: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9.5v.2',
  materials: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  inspirations: 'M7 3h10v18l-5-4-5 4z',
} as const

export function TileIcon({ shape }: { shape: keyof typeof shapes }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={shapes[shape]} />
    </svg>
  )
}

function CameraTiles({ onFiles }: { onFiles: (files: File[]) => void }) {
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    if (files.length > 0) {
      onFiles(files)
    }
  }

  return (
    <>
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
    </>
  )
}

export default CameraTiles
