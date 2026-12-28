export type Choice<T> = { value: T; label: string }

type Props<T> = { label: string; choices: Choice<T>[]; value: T | null; onChoose: (value: T) => void }

function Segmented<T extends string | boolean>({ label, choices, value, onChoose }: Props<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {choices.map((choice) => (
        <button key={String(choice.value)} type="button" className={`segmented__option${choice.value === value ? ' segmented__option--active' : ''}`} aria-pressed={choice.value === value} onClick={() => onChoose(choice.value)}>
          {choice.label}
        </button>
      ))}
    </div>
  )
}

export default Segmented
