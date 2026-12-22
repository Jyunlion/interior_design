import type { Measurement } from '../api/types.ts'
import { formatTenths, measurementMetrics } from '../lib/measurements.ts'

type Props = {
  spaces: Measurement[]
  picked: number[]
  label?: string
  onChange: (picked: number[]) => void
}

function SpaceChips({ spaces, picked, label = '選空間', onChange }: Props) {
  const all = picked.length === spaces.length

  function toggle(index: number) {
    onChange(picked.includes(index) ? picked.filter((i) => i !== index) : [...picked, index].sort((a, b) => a - b))
  }

  return (
    <div className="space-chips" role="group" aria-label={label}>
      {spaces.map((space, index) => (
        <button
          key={index}
          type="button"
          className={`chip-link${picked.includes(index) ? ' chip-link--active' : ''}`}
          aria-pressed={picked.includes(index)}
          onClick={() => toggle(index)}
        >
          {space.name} {formatTenths(measurementMetrics(space).pingTenths)}坪
        </button>
      ))}
      {spaces.length > 1 && (
        <button type="button" className="chip-link space-chips__all" onClick={() => onChange(all ? [] : spaces.map((_, index) => index))}>
          {all ? '全部取消' : '全選'}
        </button>
      )}
    </div>
  )
}

export default SpaceChips
