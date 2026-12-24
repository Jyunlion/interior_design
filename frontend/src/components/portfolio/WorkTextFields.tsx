import { styleOptions } from '../../lib/intakeLifestyle.ts'
import { maxWorkStory, maxWorkStyles, maxWorkTitle, titleIdea, type WorkDraft } from '../../lib/portfolioDraft.ts'

type Props = { draft: WorkDraft; onChange: (change: Partial<WorkDraft>) => void }

function WorkTextFields({ draft, onChange }: Props) {
  const { title, styles, areaPing, district, story } = draft
  const idea = titleIdea(draft)
  return (
    <>
      <label className="field">
        <span>作品名稱</span>
        <input className="input" value={title} maxLength={maxWorkTitle} placeholder="例：留給餐桌的光" onChange={(e) => onChange({ title: e.target.value })} />
      </label>
      {title === '' && idea && (
        <div className="chip-row">
          <button type="button" className="chip-link" onClick={() => onChange({ title: idea })}>
            用「{idea}」
          </button>
        </div>
      )}
      <div className="chip-row" role="group" aria-label="風格">
        {styleOptions.map(({ key, label }) => {
          const active = styles.includes(key)
          return (
            <button
              key={key}
              type="button"
              className={`chip-link${active ? ' chip-link--active' : ''}`}
              aria-pressed={active}
              disabled={!active && styles.length >= maxWorkStyles}
              onClick={() => onChange({ styles: active ? styles.filter((style) => style !== key) : [...styles, key] })}
            >
              {label}
            </button>
          )
        })}
      </div>
      <div className="work-form__pair">
        <label className="field">
          <span>坪數</span>
          <input className="input" inputMode="decimal" value={areaPing} placeholder="例：28" onChange={(e) => onChange({ areaPing: e.target.value })} />
        </label>
        <label className="field">
          <span>地區（到行政區）</span>
          <input className="input" value={district} maxLength={8} placeholder="例：台北市信義區" onChange={(e) => onChange({ district: e.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>介紹（選填）</span>
        <textarea className="input" rows={4} value={story} maxLength={maxWorkStory} placeholder="例：把隔間退掉一道牆，餐桌就有了窗。" onChange={(e) => onChange({ story: e.target.value })} />
      </label>
    </>
  )
}

export default WorkTextFields
