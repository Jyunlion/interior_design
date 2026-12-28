import type { ReactNode } from 'react'
import QuickIcon from '../quick/QuickIcon.tsx'

type Props = { label: string; name: string; className: string; ready?: () => boolean; onPhoto: (photo: File) => void; children?: ReactNode }

function CameraButton({ label, name, className, ready = () => true, onPhoto, children }: Props) {
  return (
    <label className={`button ${className} showroom-camera`}>
      <QuickIcon shape="camera" />
      {label}
      {children}
      <input
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={`${label}：${name}`}
        onClick={(event) => {
          if (!ready()) {
            event.preventDefault()
          }
        }}
        onChange={(event) => {
          const [photo] = event.target.files ?? []
          event.target.value = ''
          if (photo) {
            onPhoto(photo)
          }
        }}
      />
    </label>
  )
}

export default CameraButton
