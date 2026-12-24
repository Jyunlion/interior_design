type Props = { title: string; place?: string; onClose: () => void; onSkip?: () => void }

function CameraBar({ title, place, onClose, onSkip }: Props) {
  return (
    <header className="spot-camera__bar">
      <button type="button" className="spot-camera__close" aria-label="關閉" onClick={onClose}>
        ×
      </button>
      <h1>{title}</h1>
      {place && <span className="spot-camera__place">{place}</span>}
      {onSkip && (
        <button type="button" className="spot-camera__text-button" onClick={onSkip}>
          跳過
        </button>
      )}
    </header>
  )
}

export default CameraBar
