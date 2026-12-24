import { useState } from 'react'
import { crewOf } from '../../lib/siteDiary.ts'

type Props = { onSite: string[]; crews: string[]; onChange: (crews: string[]) => void }

function LogCrews({ onSite, crews, onChange }: Props) {
  const [typing, setTyping] = useState(false)
  const [name, setName] = useState('')
  const [added, setAdded] = useState<string[]>([])
  const listed = [...crews, ...[...onSite, ...added].filter((label) => !crews.some((crew) => crewOf(crew) === crewOf(label)))]
  const shown = [...new Set(listed)].sort((a, b) => place(a) - place(b))

  function place(label: string): number {
    const at = onSite.findIndex((other) => crewOf(other) === crewOf(label))
    return at < 0 ? onSite.length : at
  }

  function add() {
    const label = name.trim()
    if (label !== '') {
      setAdded((current) => [...current, label])
      onChange(crews.includes(label) ? crews : [...crews, label])
    }
    setName('')
    setTyping(false)
  }

  return (
    <div className="log-crews">
      <span className="hint">在場的工班（業主看不到）</span>
      <div className="chip-row" role="group" aria-label="在場的工班">
        {shown.map((label) => {
          const there = crews.includes(label)
          return (
            <button
              key={label}
              type="button"
              className={`chip-link${there ? ' chip-link--there' : ''}`}
              aria-pressed={there}
              onClick={() => onChange(there ? crews.filter((crew) => crew !== label) : [...crews, label])}
            >
              {there && <span aria-hidden="true">✓</span>}
              {label}
            </button>
          )
        })}
        {!typing && (
          <button type="button" className="chip-link chip-field__other" onClick={() => setTyping(true)}>
            ＋ 其他人
          </button>
        )}
      </div>
      {typing && (
        <div className="log-crews__add">
          <input
            autoFocus
            className="input"
            aria-label="其他在場的人"
            placeholder="例：冷氣安裝 2 人"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={add}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                add()
              }
            }}
          />
        </div>
      )}
    </div>
  )
}

export default LogCrews
