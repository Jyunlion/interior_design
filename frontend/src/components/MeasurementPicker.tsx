import { useState } from 'react'
import type { Measurement } from '../api/types.ts'
import { formatQuantity } from '../lib/format.ts'
import { pickedUnit, quantityOptions, sumFormula, sumMeasurements, withoutHeightText, type QuantityOption } from '../lib/measurements.ts'
import SpaceChips from './SpaceChips.tsx'

type Props = {
  spaces: Measurement[]
  unit: string
  onPick: (patch: { quantity: string; unit: string }, rooms: string[]) => void
  startsOpen?: boolean
  onClose?: () => void
}

function MeasurementPicker({ spaces, unit, onPick, startsOpen = false, onClose }: Props) {
  const initial = spaces.length === 1 ? [0] : []
  const [open, setOpen] = useState(startsOpen)
  const [chosen, setChosen] = useState<number[]>(initial)
  const [picked, setPicked] = useState('')

  function close() {
    setOpen(false)
    setChosen(initial)
    onClose?.()
  }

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

  const chosenSpaces = chosen.map((index) => spaces[index])
  const names = chosenSpaces.map((space) => space.name).join('、')

  function pick(option: QuantityOption, quantity: string) {
    const from = chosenSpaces.length > 2 ? `${chosenSpaces.length} 個空間` : names
    setPicked(`已帶入${from}${option.label} ${quantity} ${option.unit}`)
    close()
    onPick({ quantity, unit: pickedUnit(unit, option) }, chosenSpaces.map((space) => space.name))
  }

  return (
    <div className="measure-pick measure-pick--open" role="group" aria-label="帶入丈量">
      <SpaceChips spaces={spaces} picked={chosen} onChange={setChosen} />
      {chosenSpaces.length > 0 ? (
        <div className="measure-pick__options" role="group" aria-label={`用${names}的`}>
          {quantityOptions(chosenSpaces, unit).map((option) => {
            const quantity = formatQuantity(option.quantityMilli)
            const sum = sumMeasurements(chosenSpaces, option.kind)
            return (
              <div key={option.kind} className="measure-pick__option">
                <button type="button" className="button button--secondary button--small" onClick={() => pick(option, quantity)}>
                  {option.label} {quantity} {option.unit}
                </button>
                {chosenSpaces.length > 1 && <span className="hint">{sumFormula(sum, option.unit)}</span>}
                {sum.withoutHeight.length > 0 && <span className="hint text-warning">{withoutHeightText(sum)}</span>}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="hint">先選空間</p>
      )}
      <button type="button" className="button button--quiet button--small" onClick={close}>
        取消
      </button>
    </div>
  )
}

export default MeasurementPicker
