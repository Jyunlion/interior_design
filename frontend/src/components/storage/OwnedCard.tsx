import { useId } from 'react'
import type { Belongings } from '../../api/types.ts'
import { groupText, isAsked, levelAmounts, levelOf, levels, mostOwned, type OwnedGroup, type OwnedItem, type People, suggestedLevel } from '../../lib/belongings.ts'
import { Chip } from '../SpecPickers.tsx'

type StepperProps = { item: OwnedItem; about: string; count: number; onChange: (count: number) => void }

function AmountStepper({ item: { label, unit, step }, about, count, onChange }: StepperProps) {
  const name = `${about}：${label}`
  return (
    <div className="owned-count" role="group" aria-label={name}>
      <span>{label}</span>
      <button type="button" className="button button--secondary" aria-label={`${name}少 ${step} ${unit}`} disabled={count <= 0} onClick={() => onChange(Math.max(0, count - step))}>
        －
      </button>
      <output aria-live="polite">
        {count} {unit}
      </output>
      <button type="button" className="button button--secondary" aria-label={`${name}多 ${step} ${unit}`} disabled={count >= mostOwned} onClick={() => onChange(Math.min(mostOwned, count + step))}>
        ＋
      </button>
    </div>
  )
}

type Props = { group: OwnedGroup; people: People; said: string[]; saved: Belongings; owned: Belongings; onOwn: (amounts: Belongings) => void }

function OwnedCard({ group, people, said, saved, owned, onOwn }: Props) {
  const titleId = useId()
  const asked = isAsked(group, saved)
  const current = asked ? levelOf(group, people, owned) : undefined
  const mine: Belongings = Object.fromEntries(group.items.map(({ key }) => [key, owned[key] ?? 0]))
  return (
    <li className="card ask-card" aria-labelledby={titleId}>
      <div className="owned-head">
        <h3 id={titleId}>{group.ask}</h3>
        <span className="hint">{asked ? '✓ 問過了' : suggestedLevel(group, said) === 'many' ? '業主說過多，先抓多的' : '還沒問，先抓一般的'}</span>
      </div>
      <div className="cabinet-picks" role="group" aria-labelledby={titleId}>
        {levels.map(({ level, name }) => {
          const amounts = levelAmounts(group, people, level)
          return (
            <Chip key={level} active={current === level} label={`${group.ask}${name}：${groupText(group, amounts)}`} onPick={() => onOwn(amounts)}>
              {name}
            </Chip>
          )
        })}
      </div>
      {group.items.map((item) => (
        <AmountStepper key={item.key} item={item} about={group.ask} count={owned[item.key] ?? 0} onChange={(count) => onOwn({ ...mine, [item.key]: count })} />
      ))}
    </li>
  )
}

export default OwnedCard
