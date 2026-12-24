type Props = { title: string; value: string; max: number; placeholder: string; onChange: (value: string) => void }

function WeekField({ title, value, max, placeholder, onChange }: Props) {
  return (
    <label className="week-field">
      <span>{title}</span>
      <textarea className="ink-input" value={value} maxLength={max} rows={value.split('\n').length} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

export default WeekField
