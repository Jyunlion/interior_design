import { useState } from 'react'
import { maxSpaceLength } from '../../lib/beforeAfter.ts'
import { nameChoices } from '../../lib/photoSpots.ts'
import ChipField from '../ChipField.tsx'

type Props = { used: string[]; value: string; onChange: (name: string) => void }

function SpotNameField({ used, value, onChange }: Props) {
  const [choices] = useState(() => nameChoices(used))
  return (
    <ChipField label="空間" value={value} choices={choices} ready placeholder="例：客廳看玄關" matches={(choice, typed) => choice === typed} onChange={(name) => onChange(name.slice(0, maxSpaceLength))} />
  )
}

export default SpotNameField
