import type { ComponentProps, ReactNode } from 'react'
import type { IntakeHouseType } from '../../api/types.ts'
import { areaChoices, houseTypes, maxAreaTextLength, monthWithin } from '../../lib/clientIntakes.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { budgetChoices, intakeBudgetPreview, maxBudgetTextLength } from '../../lib/intakeBudget.ts'
import { roomOptions } from '../../lib/intakeLifestyle.ts'
import { roomPicture } from '../../lib/roomPictures.ts'
import ErrorText from '../ErrorText.tsx'
import HousePicture from './HousePicture.tsx'
import '../../styles/intake-home.css'

const maxSpaces = 1000
const finishChoices = [3, 6, 9, 12]

type InputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange'>

type Choice = { label: string; value: string }

function RangeQuestion({ legend, choices, value, onChange, children }: { legend: string; choices: Choice[]; value: string; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <fieldset className="stack fieldset intake-range">
      <legend>{legend}</legend>
      <div className={`intake-range__choices${choices.length === 4 ? ' intake-range__choices--four' : ''}`}>
        {choices.map((choice) => {
          const active = value === choice.value
          return (
            <button key={choice.label} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={() => onChange(active ? '' : choice.value)}>
              {choice.label}
            </button>
          )
        })}
      </div>
      {children}
    </fieldset>
  )
}

const asChoices = (labels: string[]): Choice[] => labels.map((label) => ({ label, value: label }))

type Props = {
  answers: { houseType: IntakeHouseType; area: string; budget: string; finishBy: string; spaces: string; rooms: string[] }
  onHouseType: (houseType: IntakeHouseType) => void
  onArea: (area: string) => void
  onBudget: (budget: string) => void
  onFinishBy: (month: string) => void
  onSpaces: (spaces: string) => void
  onRoom: (key: string) => void
  areaInput: InputProps
  budgetInput: InputProps
  areaError?: string
  budgetError?: string
}

function IntakeHomeFields({ answers, onHouseType, onArea, onBudget, onFinishBy, onSpaces, onRoom, areaInput, budgetInput, areaError, budgetError }: Props) {
  const { houseType, area, budget, finishBy, spaces, rooms } = answers
  const today = todayInTaipei()
  const budgetPreview = budgetChoices.includes(budget) ? '' : intakeBudgetPreview(budget)
  return (
    <>
      <fieldset className="stack fieldset">
        <legend>屋況</legend>
        <div className="intake-tiles intake-tiles--houses">
          {houseTypes.map(({ key, label }) => (
            <button key={key} type="button" className="intake-tile" aria-pressed={houseType === key} onClick={() => onHouseType(houseType === key ? '' : key)}>
              <HousePicture type={key} />
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <RangeQuestion legend="室內幾坪" choices={asChoices(areaChoices)} value={area} onChange={onArea}>
        <input
          className="input intake-range__exact"
          aria-label="室內坪數"
          value={areaChoices.includes(area) ? '' : area}
          maxLength={maxAreaTextLength}
          placeholder="知道的話直接填，例：28 坪"
          {...areaInput}
          onChange={(event) => onArea(event.target.value)}
        />
        <ErrorText id="intake-area-error" message={areaError ?? ''} />
      </RangeQuestion>
      <RangeQuestion legend="裝修預算" choices={asChoices(budgetChoices)} value={budget} onChange={onBudget}>
        <input
          className="input intake-range__exact"
          aria-label="裝修預算（萬元）"
          value={budgetChoices.includes(budget) ? '' : budget}
          maxLength={maxBudgetTextLength}
          placeholder="或直接填，例：180 萬"
          {...budgetInput}
          onChange={(event) => onBudget(event.target.value)}
        />
        {budgetError ? <ErrorText id="intake-budget-error" message={budgetError} /> : budgetPreview && <span className="hint">{budgetPreview}</span>}
      </RangeQuestion>
      <RangeQuestion legend="希望什麼時候完工" choices={finishChoices.map((months) => ({ label: `${months} 個月內`, value: monthWithin(today, months) }))} value={finishBy} onChange={onFinishBy}>
        <input className="input intake-range__exact" type="month" aria-label="完工月份" value={finishBy} onChange={(event) => onFinishBy(event.target.value)} />
      </RangeQuestion>
      <fieldset className="stack fieldset">
        <legend>想要的空間</legend>
        <div className="intake-tiles intake-tiles--rooms">
          {roomOptions.map(({ key, label }) => (
            <button key={key} type="button" className="intake-tile" aria-pressed={rooms.includes(key)} onClick={() => onRoom(key)}>
              <svg className="intake-tile__room" viewBox="0 0 24 24" aria-hidden="true">
                <path d={roomPicture(label)} />
              </svg>
              {label}
            </button>
          ))}
        </div>
        <textarea
          className="input"
          rows={2}
          maxLength={maxSpaces}
          aria-label="空間需求補充"
          value={spaces}
          placeholder="補充，例：廚房改開放式、家裡有長輩和貓"
          onChange={(event) => onSpaces(event.target.value)}
        />
      </fieldset>
    </>
  )
}

export default IntakeHomeFields
