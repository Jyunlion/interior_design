type Props = { title: string; place?: string; onClose: () => void; onSkip?: () => void; skipLabel?: string }

function CameraBar({ title, place, onClose, onSkip, skipLabel = '跳過' }: Props) {
  return (
    <header className="spot-camera__bar">
      <button type="button" className="spot-camera__close" aria-label="關閉" onClick={onClose}>
        ×
      </button>
      <h1>{title}</h1>
      {place && <span className="spot-camera__place">{place}</span>}
      {onSkip && (
        <button type="button" className="spot-camera__text-button" onClick={onSkip}>
          {skipLabel}
        </button>
      )}
    </header>
  )
}

export default CameraBar
