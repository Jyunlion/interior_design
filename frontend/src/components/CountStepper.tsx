type Props = { label: string; count: number; unit?: string; max: number; fewer: string; more: string; onChange: (count: number) => void }

function CountStepper({ label, count, unit = '', max, fewer, more, onChange }: Props) {
  return (
    <div className="count-stepper" role="group" aria-label={label}>
      <button type="button" className="button button--secondary" aria-label={fewer} disabled={count <= 1} onClick={() => onChange(count - 1)}>
        －
      </button>
      <output className="count-stepper__count" aria-live="polite">
        {count}
        {unit && ` ${unit}`}
      </output>
      <button type="button" className="button button--secondary" aria-label={more} disabled={count >= max} onClick={() => onChange(count + 1)}>
        ＋
      </button>
    </div>
  )
}

export default CountStepper
