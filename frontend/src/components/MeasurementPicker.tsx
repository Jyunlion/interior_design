import { useState } from 'react'
import type { Measurement } from '../api/types.ts'
import { formatQuantity } from '../lib/format.ts'
import { formatTenths, measurementMetrics, pickedUnit, quantityOptions } from '../lib/measurements.ts'

type Props = {
  spaces: Measurement[]
  unit: string
  onPick: (patch: { quantity: string; unit: string }) => void
}

function MeasurementPicker({ spaces, unit, onPick }: Props) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<number | null>(spaces.length === 1 ? 0 : null)
  const [picked, setPicked] = useState('')

  if (!open) {
    return (
      <div className="measure-pick">
        <button type="button" className="chip-link" onClick={() => setOpen(true)}>
          帶入丈量
        </button>
        {picked && (
          <span className="hint" role="status">
            {picked}
          </span>
        )}
      </div>
    )
  }

  const space = chosen === null ? null : spaces[chosen]
  return (
    <div className="measure-pick measure-pick--open" role="group" aria-label="帶入丈量">
      <div className="unit-picks" role="group" aria-label="選空間">
        {spaces.map((s, index) => (
          <button
            key={index}
            type="button"
            className={`chip-link${chosen === index ? ' chip-link--active' : ''}`}
            aria-pressed={chosen === index}
            onClick={() => setChosen(index)}
          >
            {s.name} {formatTenths(measurementMetrics(s).pingTenths)}坪
          </button>
        ))}
      </div>
      {space ? (
        <div className="unit-picks" role="group" aria-label={`用${space.name}的`}>
          {quantityOptions(space, unit).map((option) => {
            const quantity = formatQuantity(option.quantityMilli)
            return (
              <button
                key={option.kind}
                type="button"
                className="button button--secondary button--small"
                onClick={() => {
                  const text = `已帶入${space.name}${option.label} ${quantity} ${option.unit}`
                  setPicked(text)
                  setOpen(false)
                  onPick({ quantity, unit: pickedUnit(unit, option) })
                }}
              >
                {option.label} {quantity} {option.unit}
              </button>
            )
          })}
        </div>
      ) : (
        <p className="hint">先選空間</p>
      )}
      <button type="button" className="button button--quiet button--small" onClick={() => setOpen(false)}>
        取消
      </button>
    </div>
  )
}

export default MeasurementPicker
