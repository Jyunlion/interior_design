import { useState } from 'react'
import { maxSpaceLength } from '../../lib/beforeAfter.ts'
import { useCaseRooms } from '../../lib/caseRooms.ts'
import { nameChoices } from '../../lib/photoSpots.ts'
import ChipField from '../ChipField.tsx'

type Props = { caseId: number; used: string[]; value: string; onChange: (name: string) => void }

function SpotNameField({ caseId, used, value, onChange }: Props) {
  const [taken] = useState(used)
  const { rooms, ready } = useCaseRooms(caseId)
  return (
    <ChipField label="空間" value={value} choices={nameChoices(rooms, taken)} ready={ready} placeholder="例：客廳看玄關" matches={(choice, typed) => choice === typed} onChange={(name) => onChange(name.slice(0, maxSpaceLength))} />
  )
}

export default SpotNameField
