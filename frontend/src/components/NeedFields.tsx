import { useId, useState, type Ref } from 'react'
import type { NeedAdditionInput } from '../api/types.ts'
import { maxNeedSpace, maxNeedText, needPriorities, wholeHome } from '../lib/needs.ts'
import '../styles/needs.css'

type Props = {
  value: NeedAdditionInput
  spaces: string[]
  textLabel: string
  placeholder?: string
  textRef?: Ref<HTMLInputElement>
  onChange: (value: NeedAdditionInput) => void
}

function NeedFields({ value, spaces, textLabel, placeholder, textRef, onChange }: Props) {
  const [custom, setCustom] = useState(!spaces.includes(value.space))
  const titleId = useId()

  function pickSpace(space: string) {
    setCustom(false)
    onChange({ ...value, space })
  }

  return (
    <>
      <div className="chip-row need-spaces" role="group" aria-label="空間">
        {spaces.map((space) => (
          <button
            key={space}
            type="button"
            className={`chip-link${!custom && value.space === space ? ' chip-link--active' : ''}`}
            aria-pressed={!custom && value.space === space}
            onClick={() => pickSpace(space)}
          >
            {space}
          </button>
        ))}
        <button
          type="button"
          className={`chip-link${custom ? ' chip-link--active' : ''}`}
          aria-pressed={custom}
          onClick={() => {
            setCustom(true)
            onChange({ ...value, space: '' })
          }}
        >
          其他空間
        </button>
      </div>
      {custom && (
        <label className="field">
          <span>空間名稱</span>
          <input className="input" maxLength={maxNeedSpace} value={value.space} placeholder={`例：書房，沒填就是${wholeHome}`} onChange={(e) => onChange({ ...value, space: e.target.value })} />
        </label>
      )}
      <label className="field">
        <span>{textLabel}</span>
        <input ref={textRef} className="input" maxLength={maxNeedText} value={value.text} placeholder={placeholder} enterKeyHint="done" onChange={(e) => onChange({ ...value, text: e.target.value })} />
      </label>
      <div className="need-priority">
        <span id={titleId} className="visually-hidden">
          重要程度
        </span>
        <div className="segmented segmented--4" role="group" aria-labelledby={titleId}>
          {needPriorities.map(({ key, label }) => (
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
