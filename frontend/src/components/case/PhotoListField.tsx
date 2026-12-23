import { useState } from 'react'
import { maxPhotoListNames, maxPhotoNameLength } from '../../lib/photoLists.ts'
import type { PhotoChoice } from './photoChoice.ts'
import '../../styles/crew-photo-list.css'

function PhotoListField({ photos }: { photos: PhotoChoice }) {
  const [extra, setExtra] = useState('')
  const { options, chosen, locked, choose } = photos
  if (options.length === 0) {
    return null
  }
  const full = chosen.length >= maxPhotoListNames
  const name = extra.trim()

  function toggle(option: string) {
    choose(chosen.includes(option) ? chosen.filter((other) => other !== option) : [...chosen, option])
  }

  function addExtra() {
    if (name && !full) {
      choose([...chosen.filter((other) => other !== name), name])
      setExtra('')
    }
  }

  return (
    <div className="stack photo-list-field" role="group" aria-label="封起來前要拍的照片">
      <span className="photo-list-field__label">封起來前要拍的照片</span>
      <span className="hint">{chosen.length === 0 ? '沒有選，師傅不會看到拍照清單。' : `師傅在連結裡會看到這 ${chosen.length} 項，點一下就能取消。`}</span>
      <div className="chip-row">
        {options.map((option) => {
          const on = chosen.includes(option)
          const kept = locked.includes(option)
          return (
            <button key={option} type="button" className={`chip-link${on ? ' chip-link--active' : ''}`} aria-pressed={on} disabled={kept || (!on && full)} onClick={() => toggle(option)}>
              {option}
              {kept && '（已拍）'}
            </button>
          )
        })}
      </div>
      <div className="photo-list-field__add">
        <input
          className="input"
          aria-label="加一項要拍的"
          placeholder="加一項，例：糞管接頭"
          value={extra}
          maxLength={maxPhotoNameLength}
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
        <button type="button" className="button button--secondary" disabled={!name || full} onClick={addExtra}>
          加入
        </button>
      </div>
    </div>
  )
}

export default PhotoListField
