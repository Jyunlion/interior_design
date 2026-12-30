import { bookedSoon, crewSections, freeToday, tradeChoices, type CrewListing } from '../../lib/crewBook.ts'
import CrewRow, { Unpaid } from './CrewRow.tsx'
import { WeeksScale } from './WeeksTape.tsx'
import '../../styles/chip-strip.css'
import TradeIcon from '../TradeIcon.tsx'

export type OpenedTrades = Record<string, boolean>

type ListProps = { booked: boolean; openedId?: number; today: string }

type Props = ListProps & {
  crews: CrewListing[]
  query: string
  trade: string
  onTrade: (trade: string) => void
  openedTrades: OpenedTrades
  onOpenTrade: (title: string, open: boolean) => void
}

function Rows({ crews, booked, openedId, today }: ListProps & { crews: CrewListing[] }) {
  return (
    <>
      {booked && crews.some((crew) => bookedSoon(crew, today)) && <WeeksScale today={today} />}
      <ul className="group">
        {crews.map((crew) => (
          <CrewRow key={crew.contact.id} crew={crew} booked={booked} opened={crew.contact.id === openedId} today={today} />
        ))}
      </ul>
    </>
  )
}

function freeCount(crews: CrewListing[], today: string): number {
  return crews.filter((crew) => freeToday(crew, today)).length
}

function freeLine(crews: CrewListing[], today: string): string {
  const free = freeCount(crews, today)
  if (free === crews.length || free === 0) {
    return `今天${crews.length > 1 ? ` ${crews.length} 位都` : ''}${free > 0 ? '沒排' : '有排'}`
  }
  return `今天 ${free}／${crews.length} 位沒排`
}

function CrewList({ crews, booked, query, trade, onTrade, openedTrades, onOpenTrade, openedId, today }: Props) {
  const choices = tradeChoices(crews.map(({ contact }) => contact))
  const picked = choices.some(({ key }) => key === trade) ? trade : ''
  const sections = crewSections(crews, { trade: picked, query }, today)
  const rows = { booked, openedId, today }
  const folds = sections.filter(({ folded }) => folded)

  return (
    <>
      {choices.length > 1 && (
        <div className="chip-strip" role="group" aria-label="看哪個工種">
          {[{ key: '', label: '全部', count: crews.length }, ...choices].map(({ key, label, count }) => (
            <button key={key} type="button" className={`chip-link${key === picked ? ' chip-link--active' : ''}`} aria-pressed={key === picked} onClick={() => onTrade(key)}>
              {key && <TradeIcon trade={label} size="small" />}
              {label} <span className="crew-chip__count">{count}</span>
            </button>
          ))}
        </div>
      )}
      {sections.length === 0 && <p className="empty">{query.trim() ? `找不到「${query.trim()}」。` : '沒有這個工種的師傅。'}</p>}
      {sections
        .filter(({ folded }) => !folded)
        .map(({ title, crews: inSection }) => (
          <section key={title} className="crew-section" aria-label={title}>
            <h2 className="section-title">
              {title}
              <span className="muted">
                {inSection.length} 位{booked && picked && `・今天沒排 ${freeCount(inSection, today)} 位`}
              </span>
            </h2>
            <Rows {...rows} crews={inSection} />
          </section>
        ))}
      {folds.length > 0 && (
        <div className="group crew-trades">
          {folds.map(({ title, crews: inSection }) => (
            <section key={title} aria-label={title}>
              <details
                open={openedTrades[title] ?? inSection.some(({ contact }) => contact.id === openedId)}
                onToggle={({ currentTarget }) => onOpenTrade(title, currentTarget.open)}
              >
                <summary>
                  <TradeIcon trade={title} />
                  <h2>{title}</h2>
                  <Unpaid amount={inSection.reduce((sum, { unpaid }) => sum + unpaid, 0)} />
                  <span className="crew-trades__free">{booked ? freeLine(inSection, today) : `${inSection.length} 位`}</span>
                </summary>
                <Rows {...rows} crews={inSection} />
              </details>
            </section>
          ))}
        </div>
      )}
    </>
  )
}

export default CrewList
