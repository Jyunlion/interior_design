import { type ReactNode, type Ref, useId, useState } from 'react'
import SeenBy, { type Viewer } from './SeenBy.tsx'
import '../styles/cabinets.css'

export function Chip({ active, label, onPick, children }: { active: boolean; label?: string; onPick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} aria-label={label} onClick={onPick}>
      {children}
    </button>
  )
}

export function LaterFields({ label, chosen, folded, children }: { label: string; chosen: string[]; folded: boolean; children: ReactNode }) {
  const picked = chosen.filter(Boolean).join('、')
  return (
    <details className="cabinet-more" open={!folded}>
      <summary>
        <span>
          {label}
          <span className="muted">{picked ? `：${picked}` : '（還沒定可以先跳過）'}</span>
        </span>
      </summary>
      <div className="stack">{children}</div>
    </details>
  )
}

type PicksProps<T> = { label: string; className?: string; options: T[]; value: string; picture?: (option: T) => ReactNode; onPick: (option: T) => void }

export function Picks<T extends string>({ label, className = 'cabinet-picks', options, value, picture, onPick }: PicksProps<T>) {
  const id = useId()
  return (
    <>
      <p id={id} className="cabinet-label">
        {label}
      </p>
      <div className={picture ? 'picture-picks' : className} role="group" aria-labelledby={id}>
        {options.map((option) => (
          <Chip key={option} active={value === option} onPick={() => onPick(option)}>
            {picture?.(option)}
            {option}
          </Chip>
        ))}
      </div>
    </>
  )
}

type KindProps = { title: string; kinds: string[]; value: string; max: number; placeholder: string; symbolOf?: (kind: string) => ReactNode; onChange: (kind: string) => void }

export function KindPicker({ title, kinds, value, max, placeholder, symbolOf, onChange }: KindProps) {
  const titleId = useId()
  const [custom, setCustom] = useState(!kinds.includes(value))

  function pick(kind: string, typing: boolean) {
    setCustom(typing)
    onChange(kind)
  }

  return (
    <>
      <p id={titleId} className="cabinet-label">
        {title}
      </p>
      <div className={symbolOf ? 'symbol-picks' : 'cabinet-picks'} role="group" aria-labelledby={titleId}>
        {kinds.map((kind) => (
          <Chip key={kind} active={!custom && value === kind} onPick={() => pick(kind, false)}>
            {symbolOf?.(kind)}
            {kind}
          </Chip>
        ))}
        <Chip active={custom} label={`其他${title}`} onPick={() => pick('', true)}>
          {symbolOf?.('')}
          其他
        </Chip>
      </div>
      {custom && <TextField label={`${title}名稱`} max={max} value={value} placeholder={placeholder} onChange={onChange} />}
    </>
  )
}

type TextProps = { label: string; seenBy?: Viewer; value: string; placeholder: string; max: number; inputRef?: Ref<HTMLInputElement>; onChange: (text: string) => void }

export function TextField({ label, seenBy, value, placeholder, max, inputRef, onChange }: TextProps) {
  return (
    <label className="field">
      <span>
        {label}
        {seenBy && <SeenBy who={seenBy} />}
      </span>
      <input ref={inputRef} className="input" maxLength={max} value={value} placeholder={placeholder} enterKeyHint="done" onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

export function CommonText({ options, name, ...field }: TextProps & { name: string; options: string[] }) {
  const titleId = useId()
  const [typing, setTyping] = useState(false)
  const custom = typing || (field.value !== '' && !options.includes(field.value))

  function pick(option: string) {
    setTyping(false)
    field.onChange(field.value === option ? '' : option)
  }

  function write() {
    setTyping(true)
    if (options.includes(field.value)) {
      field.onChange('')
    }
  }

  return (
    <>
      <p id={titleId} className="cabinet-label">
        {field.label}
      </p>
      <div className="cabinet-picks text-picks" role="group" aria-label={name}>
        {options.map((option) => (
          <Chip key={option} active={!custom && field.value === option} onPick={() => pick(option)}>
            {option}
          </Chip>
        ))}
        <Chip active={custom} label={`其他${field.label}`} onPick={write}>
          其他
        </Chip>
      </div>
      {custom && (
        <input
          autoFocus={typing}
          className="input"
          aria-labelledby={titleId}
          maxLength={field.max}
          value={field.value}
          placeholder={field.placeholder}
          enterKeyHint="done"
          onChange={(event) => {
            setTyping(true)
            field.onChange(event.target.value)
          }}
        />
      )}
    </>
  )
}
