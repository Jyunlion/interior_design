import { useEffect, useState } from 'react'
import { api } from '../../api/client.ts'

type Props = { caseId: number; value: string; onPick: (space: string) => void }

function MeasuredSpacePicks({ caseId, value, onPick }: Props) {
  const [spaces, setSpaces] = useState<string[]>([])

  useEffect(() => {
    let active = true
    api
      .listMeasurements(caseId)
      .then((measured) => active && setSpaces([...new Set(measured.map(({ name }) => name).filter(Boolean))]))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [caseId])

  if (spaces.length === 0) {
    return null
  }
  return (
    <div className="chip-row" role="group" aria-label="丈量過的空間">
      {spaces.map((space) => (
        <button key={space} type="button" className={`chip-link${value.trim() === space ? ' chip-link--active' : ''}`} aria-pressed={value.trim() === space} onClick={() => onPick(space)}>
          {space}
        </button>
      ))}
    </div>
  )
}

export default MeasuredSpacePicks
