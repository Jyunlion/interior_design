type Props = { label: string; placeholder: string; maxLength: number; value: string; className?: string; onChange: (value: string) => void }

const charactersPerRow = 22
const mostRows = 8

function rowsFor(value: string): number {
  return Math.min(mostRows, value.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / charactersPerRow)), 0))
}

function GrowingText({ label, placeholder, maxLength, value, className = '', onChange }: Props) {
  return <textarea className={`ink-input ${className}`} aria-label={label} placeholder={placeholder} rows={rowsFor(value)} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} />
}

export default GrowingText
