import type { CrewListing } from '../../lib/crewBook.ts'
import { crewSections, freeToday, tradeChoices } from '../../lib/crewBook.ts'
import CrewRow from './CrewRow.tsx'
import { WeeksScale } from './WeeksTape.tsx'
import '../../styles/chip-strip.css'

type Props = { crews: CrewListing[]; booked: boolean; query: string; trade: string; onTrade: (trade: string) => void; openedId?: number; today: string }

function CrewList({ crews, booked, query, trade, onTrade, openedId, today }: Props) {
  const choices = tradeChoices(crews.map(({ contact }) => contact))
  const picked = choices.some(({ key }) => key === trade) ? trade : ''
  const sections = crewSections(crews, { trade: picked, query }, today)

  return (
    <>
      {choices.length > 1 && (
        <div className="chip-strip" role="group" aria-label="看哪個工種">
          {[{ key: '', label: '全部', count: crews.length }, ...choices].map(({ key, label, count }) => (
            <button key={key} type="button" className={`chip-link${key === picked ? ' chip-link--active' : ''}`} aria-pressed={key === picked} onClick={() => onTrade(key)}>
              {label} <span className="crew-chip__count">{count}</span>
            </button>
          ))}
        </div>
      )}
      {sections.length === 0 && <p className="empty">{query.trim() ? `找不到「${query.trim()}」。` : '沒有這個工種的師傅。'}</p>}
      {sections.map(({ title, crews: inSection }, index) => {
        const free = inSection.filter((crew) => freeToday(crew, today)).length
        return (
          <section key={title} className="crew-section" aria-label={title}>
            <h2 className="section-title">
              {title}
              <span className="muted">
                {inSection.length} 位{booked && picked && `・今天沒排 ${free} 位`}
              </span>
            </h2>
            {booked && index === 0 && <WeeksScale today={today} />}
            <ul className="group">
              {inSection.map((crew) => (
                <CrewRow key={crew.contact.id} crew={crew} booked={booked} opened={crew.contact.id === openedId} today={today} />
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}

export default CrewList
