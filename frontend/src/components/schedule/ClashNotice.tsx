import { useState } from 'react'
import { shortRange } from '../../lib/crewDateChange.ts'
import { type Clash, clashSites, daysText } from '../../lib/scheduleBoard.ts'
import MoreRows from '../MoreRows.tsx'
import '../../styles/schedule-board.css'

const shownFirst = 2

function ClashNotice({ clashes, onShow }: { clashes: Clash[]; onShow?: (day: string) => void }) {
  const [open, setOpen] = useState(false)
  if (clashes.length === 0) {
    return null
  }
  const shown = open || clashes.length === shownFirst + 1 ? clashes : clashes.slice(0, shownFirst)
  return (
    <section className="clashes" aria-label="撞期">
      <ul>
        {shown.map((clash) => {
          const text = (
            <span>
              <strong>
                撞期：{clash.who} {daysText(clash.days, (startsOn, endsOn) => shortRange({ startsOn, endsOn }))}
              </strong>
              <span className="clashes__sites">{clashSites(clash)}</span>
            </span>
          )
          return (
            <li key={`${clash.crews.map(({ id }) => id).join('-')}-${clash.days[0]}`}>
              {onShow ? (
                <button type="button" className="clashes__show" onClick={() => onShow(clash.days[0])}>
                  {text}
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </button>
              ) : (
                text
              )}
            </li>
          )
        })}
        {clashes.length > shownFirst + 1 && <MoreRows hidden={clashes.length - shownFirst} open={open} onToggle={() => setOpen(!open)} unit="筆撞期" />}
      </ul>
    </section>
  )
}

export default ClashNotice
