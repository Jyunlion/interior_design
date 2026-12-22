import { useState, type ReactNode } from 'react'
import type { IntakeLifestyle } from '../../api/types.ts'
import {
  cookingOptions,
  householdOptions,
  keepOptions,
  lifestyleSummary,
  maxHousehold,
  maxLifestyleNote,
  petOptions,
  storageOptions,
  styleOptions,
  toggleChoice,
  toggleStyle,
  type IntakeOption,
} from '../../lib/intakeLifestyle.ts'
import '../../styles/intake-lifestyle.css'

function ChipGroup({ legend, options, picked, onToggle, children }: { legend: string; options: IntakeOption[]; picked: string[]; onToggle: (key: string) => void; children?: ReactNode }) {
  return (
    <fieldset className="stack fieldset">
      <legend>{legend}</legend>
      <div className="chip-row">
        {options.map((option) => {
          const active = picked.includes(option.key)
          return (
            <button key={option.key} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={() => onToggle(option.key)}>
              {option.label}
            </button>
          )
        })}
      </div>
      {children}
    </fieldset>
  )
}

function CountStepper({ label, count, onChange }: { label: string; count: number; onChange: (count: number) => void }) {
  return (
    <div className="intake-count" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="button button--secondary" aria-label={`${label}少一位`} disabled={count <= 0} onClick={() => onChange(count - 1)}>
        －
      </button>
      <output aria-live="polite">{count}</output>
      <button type="button" className="button button--secondary" aria-label={`${label}多一位`} disabled={count >= maxHousehold} onClick={() => onChange(count + 1)}>
        ＋
      </button>
    </div>
  )
}

type Props = { lifestyle: IntakeLifestyle; onChange: (lifestyle: IntakeLifestyle) => void; hasPhotos: boolean; children: ReactNode }

function IntakeLifestyleFields({ lifestyle, onChange, hasPhotos, children }: Props) {
  const [open, setOpen] = useState(() => hasPhotos || lifestyleSummary(lifestyle).length > 0)
  const set = (change: Partial<IntakeLifestyle>) => onChange({ ...lifestyle, ...change })

  return (
    <details className="card intake-lifestyle" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>生活習慣與喜歡的風格（選填）</summary>
      <div className="stack">
        <fieldset className="stack fieldset">
          <legend>誰會住在這裡</legend>
          {householdOptions.map(({ key, label }) => (
            <CountStepper key={key} label={label} count={lifestyle[key]} onChange={(count) => set({ [key]: count })} />
          ))}
        </fieldset>
        <ChipGroup legend="寵物" options={petOptions} picked={lifestyle.pets} onToggle={(key) => onChange(toggleChoice(lifestyle, 'pets', key))} />
        <ChipGroup legend="多常下廚" options={cookingOptions} picked={[lifestyle.cooking]} onToggle={(key) => set({ cooking: lifestyle.cooking === key ? '' : key })} />
        <ChipGroup legend="收納習慣" options={storageOptions} picked={lifestyle.storage} onToggle={(key) => onChange(toggleChoice(lifestyle, 'storage', key))} />
        <ChipGroup legend="想保留或沿用的東西" options={keepOptions} picked={lifestyle.keepItems} onToggle={(key) => onChange(toggleChoice(lifestyle, 'keepItems', key))}>
          <input
            className="input"
            aria-label="其他想保留的東西"
            value={lifestyle.keepNote}
            maxLength={maxLifestyleNote}
            placeholder="其他，例：阿嬤的五斗櫃"
            onChange={(event) => set({ keepNote: event.target.value })}
          />
        </ChipGroup>
        <ChipGroup legend="喜歡的風格" options={styleOptions} picked={lifestyle.stylesLiked} onToggle={(key) => onChange(toggleStyle(lifestyle, 'stylesLiked', key))} />
        <ChipGroup legend="不喜歡的風格" options={styleOptions} picked={lifestyle.stylesDisliked} onToggle={(key) => onChange(toggleStyle(lifestyle, 'stylesDisliked', key))}>
          <input
            className="input"
            aria-label="風格補充"
            value={lifestyle.styleNote}
            maxLength={maxLifestyleNote}
            placeholder="風格補充，例：喜歡木頭色，不要太暗"
            onChange={(event) => set({ styleNote: event.target.value })}
          />
        </ChipGroup>
        {children}
      </div>
    </details>
  )
}

export default IntakeLifestyleFields
