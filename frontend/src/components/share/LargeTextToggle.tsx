import { useLargeText } from '../../lib/largeText.ts'

function LargeTextToggle() {
  const [large, setLarge] = useLargeText()
  return (
    <button type="button" className="large-text-toggle no-print" aria-pressed={large} aria-label="字放大" onClick={() => setLarge(!large)}>
      <span aria-hidden="true">aA</span>
    </button>
  )
}

export default LargeTextToggle
