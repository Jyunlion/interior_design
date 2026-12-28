import { useState } from 'react'
import type { QuickCase } from '../../lib/quickCases.ts'

type Props = {
  cases: QuickCase[]
  chosen: QuickCase | undefined
  picking: boolean
  shortcuts: boolean
  onPicking: (picking: boolean) => void
  onChoose: (caseId: number) => void
}

const searchAbove = 6
const shortcutsShown = 2

export function CasePicker({ cases, chosen, onChoose }: Pick<Props, 'cases' | 'onChoose'> & Partial<Pick<Props, 'chosen'>>) {
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const shown = cases.filter((c) => c.name.toLowerCase().includes(wanted))
  return (
    <>
      {cases.length > searchAbove && <input className="input" type="search" aria-label="搜尋案件" placeholder="搜尋案名" value={query} onChange={(event) => setQuery(event.target.value)} />}
      <ul className="group" aria-label="選案件">
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" className="list__button" aria-pressed={c.id === chosen?.id} onClick={() => onChoose(c.id)}>
              <span className="group__main">
                <span className="group__title">{c.name}</span>
                {c.today && <span className="muted">{c.today}</span>}
              </span>
              {c.id === chosen?.id && <span aria-hidden="true">✓</span>}
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="empty">找不到「{query.trim()}」。</p>}
    </>
  )
}

function QuickCaseBar({ cases, chosen, picking, shortcuts, onPicking, onChoose }: Props) {
  const others = shortcuts && !picking ? cases.filter((c) => c.today && c.id !== chosen?.id).slice(0, shortcutsShown) : []
  const canChange = cases.some((c) => c.id !== chosen?.id)
  return (
    <>
      <button type="button" className="quick-case" aria-expanded={picking} disabled={!canChange} onClick={() => onPicking(!picking)}>
        <span className="quick-case__main">
          <span className="muted">記到{chosen?.today && `（${chosen.today}）`}</span>
          <strong className="quick-case__name">{chosen?.name ?? '讀取案件…'}</strong>
        </span>
        {canChange && <span className="quick-case__change">{picking ? '收合' : '換案件'}</span>}
      </button>
      {others.length > 0 && (
        <div className="quick-case__others" role="group" aria-label="今天的其他案件">
          {others.map((c) => (
            <button key={c.id} type="button" className="chip-link" onClick={() => onChoose(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      {picking && <CasePicker cases={cases} chosen={chosen} onChoose={onChoose} />}
    </>
  )
}

export default QuickCaseBar
