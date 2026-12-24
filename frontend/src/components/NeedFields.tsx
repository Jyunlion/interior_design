import { useId, type Ref } from 'react'
import type { NeedAdditionInput } from '../api/types.ts'
import { maxNeedText, needPriorities, withNeedText } from '../lib/needs.ts'
import SpacePicker from './SpacePicker.tsx'
import '../styles/needs.css'

type Props = {
  value: NeedAdditionInput
  spaces: string[]
  textLabel: string
  priorities?: typeof needPriorities
  placeholder?: string
  textRef?: Ref<HTMLInputElement>
  priorityFollowsText?: boolean
  onChange: (value: NeedAdditionInput) => void
}

function NeedFields({ value, spaces, textLabel, priorities = needPriorities, placeholder, textRef, priorityFollowsText = false, onChange }: Props) {
  const titleId = useId()

  return (
    <>
      <SpacePicker value={value.space} spaces={spaces} onChange={(space) => onChange({ ...value, space })} />
      <label className="field">
        <span>{textLabel}</span>
        <input ref={textRef} className="input" maxLength={maxNeedText} value={value.text} placeholder={placeholder} enterKeyHint="done" onChange={(e) => onChange(priorityFollowsText ? withNeedText(value, e.target.value) : { ...value, text: e.target.value })} />
      </label>
      <div className="need-priority">
        <span id={titleId} className="visually-hidden">
          重要程度
        </span>
        <div className={`segmented segmented--4${priorities.length > 3 ? ' segmented--pairs' : ''}`} role="group" aria-labelledby={titleId}>
          {priorities.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={`segmented__option${value.priority === key ? ' segmented__option--active' : ''}`}
              aria-pressed={value.priority === key}
              onClick={() => onChange({ ...value, priority: key })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

export default NeedFields
