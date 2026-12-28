import type { CaseCrewAssignment, CrewContact, KeyHolder } from '../../api/types.ts'
import { addDays } from '../../lib/dateText.ts'
import { crewChoices, holderName, otherContacts, sameHolder, sharedPlaces, withMe } from '../../lib/siteKeys.ts'

type Props = { label: string; visits: CaseCrewAssignment[]; contacts: CrewContact[]; today: string; chosen?: KeyHolder; except?: KeyHolder; disabled?: boolean; onChoose: (holder: KeyHolder) => void }

function HolderPicker({ label, visits, contacts, today, chosen, except, disabled = false, onChoose }: Props) {
  const crews = crewChoices(visits, today, addDays(today, 1))
  const others = otherContacts(contacts, crews)
  const places = [withMe, ...sharedPlaces].map((holder) => ({ holder, label: holderName(holder), hint: '' }))
  const listed = [...crews, ...places].filter(({ holder }) => !except || !sameHolder(holder, except))
  const fromBook = chosen?.kind === 'crew' && !crews.some(({ holder }) => sameHolder(holder, chosen)) ? chosen.name : ''
  return (
    <div className="key-picker" role="group" aria-label={label}>
      <div className="chip-row">
        {listed.map(({ holder, label: name, hint }) => {
          const active = chosen !== undefined && sameHolder(holder, chosen)
          return (
            <button key={`${holder.kind}-${holder.name}`} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={chosen ? active : undefined} disabled={disabled} onClick={() => onChoose(holder)}>
              {name}
              {hint && <span className="key-picker__hint">{hint}</span>}
            </button>
          )
        })}
      </div>
      {others.length > 0 && (
        <label className="field">
          <span>通訊錄的其他師傅</span>
          <select className="input" value={fromBook} disabled={disabled} onChange={(event) => event.target.value && onChoose({ kind: 'crew', name: event.target.value })}>
            <option value="">選師傅</option>
            {others
              .filter(({ name }) => except?.name !== name)
              .map(({ id, name, trades }) => (
                <option key={id} value={name}>
                  {[name, trades.join('、')].filter(Boolean).join('・')}
                </option>
              ))}
          </select>
        </label>
      )}
    </div>
  )
}

export default HolderPicker
