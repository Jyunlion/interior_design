import { useState } from 'react'
import { maxStandardLength, maxStandards } from '../../lib/workStandards.ts'
import type { TradeChoice } from './tradeChoice.ts'
import '../../styles/work-standards.css'

function StandardsField({ standards, trade }: { standards: TradeChoice; trade: string }) {
  const [extra, setExtra] = useState('')
  const { options, chosen, choose } = standards
  if (!trade.trim()) {
    return null
  }
  const full = chosen.length >= maxStandards
  const line = extra.trim()

  function toggle(option: string) {
    choose(chosen.includes(option) ? chosen.filter((other) => other !== option) : options.filter((other) => other === option || chosen.includes(other)))
  }

  function addExtra() {
    if (line && !full) {
      choose([...chosen.filter((other) => other !== line), line])
      setExtra('')
    }
  }

  return (
    <fieldset className="standards-field">
      <legend>施工要求</legend>
      <p className="hint">{chosen.length === 0 ? '這次沒有施工要求，師傅不會看到。' : `師傅在連結裡會看到勾選的 ${chosen.length} 條，不要的取消勾選。`}</p>
      {options.map((option) => {
        const on = chosen.includes(option)
        return (
          <label key={option} className="checkbox">
            <input type="checkbox" checked={on} disabled={!on && full} onChange={() => toggle(option)} />
            <span>{option}</span>
          </label>
        )
      })}
      <div className="standards-field__add">
        <input
          className="input"
          aria-label="加一條這次的要求"
          placeholder="加一條，例：主牆磁磚對花"
          value={extra}
          maxLength={maxStandardLength}
          disabled={full}
          onChange={(event) => setExtra(event.target.value)}
          onBlur={addExtra}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              addExtra()
            }
          }}
        />
        <button type="button" className="button button--secondary" aria-label="加入這條要求" disabled={!line || full} onClick={addExtra}>
          加入
        </button>
      </div>
    </fieldset>
  )
}

export default StandardsField
