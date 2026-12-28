import type { ComponentProps } from 'react'
import { typedBudgetUnit } from '../lib/intakeBudget.ts'

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'inputMode' | 'className'> & { value: string; onChange: (text: string) => void }

function WanInput({ value, onChange, ...input }: Props) {
  return (
    <>
      <input {...input} className="input" inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} />
      <span aria-hidden="true">{typedBudgetUnit(value)}</span>
    </>
  )
}

export default WanInput
