import { useId, type ComponentProps, type ReactNode } from 'react'
import MoneyInput from './MoneyInput.tsx'

type Props = Omit<ComponentProps<typeof MoneyInput>, 'id' | 'aria-label'> & { label: ReactNode; children?: ReactNode }

function MoneyField({ label, children, ...input }: Props) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <MoneyInput {...input} id={id} />
      {children}
    </div>
  )
}

export default MoneyField
