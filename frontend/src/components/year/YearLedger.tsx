import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { YearCase, YearGoal } from '../../api/types.ts'
import { caseMarginPath } from '../../lib/casePlaces.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { studioCostsPath } from '../../lib/studioCosts.ts'
import { isAtMost, isMiddle, stillMissesCosts, unsureText, usualCaseNote, usualCaseTitle, wanText, yearCaseLink, yearCaseNote } from '../../lib/yearGoal.ts'
import Money from '../Money.tsx'
import MoneyFold from '../MoneyFold.tsx'
import MoreRows from '../MoreRows.tsx'

const casesShown = 5

function CaseRows({ cases, today, shown = casesShown }: { cases: YearCase[]; today: string; shown?: number }) {
  const [open, setOpen] = useState(false)
  const { first, hidden } = foldRows(cases, shown)
  return (
    <>
      {(open ? cases : first).map((found) => (
        <li key={found.caseId}>
          <Link className="group__link" to={yearCaseLink(found)}>
            <span className="group__main">
              <span className="group__title">{found.caseName}</span>
              <span className="muted">{unsureText(found) || yearCaseNote(found, today)}</span>
            </span>
            {!found.unsure && (
              <span className="group__aside">
                {found.completed && !found.costsIncomplete ? <Money amount={found.profit} /> : <span className="money">{`${found.atMost ? '最多' : '約'} ${wanText(found.profit)}`}</span>}
              </span>
            )}
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
        </li>
      ))}
      <MoreRows hidden={hidden} open={open} onToggle={() => setOpen(!open)} unit="案" />
    </>
  )
}

function Line({ label, children, to }: { label: string; children: ReactNode; to?: string }) {
  const inside = (
    <>
      <span className="group__main">{label}</span>
      <span className="group__aside">{children}</span>
      {to && (
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      )}
    </>
  )
  return (
    <li>
      {to ? (
        <Link className="group__link" to={to}>
          {inside}
        </Link>
      ) : (
        <div className="group__item">{inside}</div>
      )}
    </li>
  )
}

function CostsLine({ label, amount }: { label: string; amount: number }) {
  return amount === 0 ? null : (
    <Line label={label} to={studioCostsPath}>
      <Money amount={-amount} />
    </Line>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="stack" aria-label={title}>
      <h2 className="section-title">{title}</h2>
      {note && <p className="hint">{note}</p>}
      <ul className="group">{children}</ul>
    </section>
  )
}

export function UnsureCases({ year }: { year: YearGoal }) {
  return year.unsure.length === 0 ? null : (
    <MoneyFold title="還看不準，沒算進去" count={year.unsure.length} unit="案" hint="補好就會算進來。">
      <ul className="group">
        <CaseRows cases={year.unsure} today={year.today} shown={year.unsure.length} />
      </ul>
    </MoneyFold>
  )
}

function UsualCase({ year: { usual, usualFrom = [], today } }: { year: YearGoal }) {
  return usualFrom.length === 0 ? null : (
    <MoneyFold title={usualCaseTitle(usual)} count={usualFrom.length} unit="案">
      <ul className="group">
        {usualFrom.map((source, index) => (
          <li key={source.caseId}>
            <Link className="group__link" to={caseMarginPath(source.caseId, source.completed)}>
              <span className="group__main">
                <span className="group__title">{source.caseName}</span>
                <span className="muted">{usualCaseNote(source, today)}</span>
              </span>
              <span className="group__aside">
                {isMiddle(index, usualFrom.length) && <span className="badge badge--sent">取中間</span>}
                <span className="money">{`${source.atMost ? '最多' : '約'} ${wanText(source.earned)}`}</span>
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </MoneyFold>
  )
}

function YearLedger({ year }: { year: YearGoal }) {
  const { done, inHand, nextYear, designFees, studioCostsPaid, studioCostsAhead, today } = year
  const nextTotal = nextYear.reduce((sum, { profit }) => sum + profit, 0)
  return (
    <>
      <Section title="已經留下的">
        <CaseRows cases={done} today={today} />
        {done.length === 0 && <li className="group__item muted">{year.unsure.some(({ completed }) => completed) ? '今年做完的案子還看不準，列在上面。' : '今年還沒有驗收的案子。'}</li>}
        {designFees.received !== 0 && (
          <Line label="今年收到的設計費">
            <Money amount={designFees.received} />
          </Line>
        )}
        <CostsLine label="工作室開銷，到今天" amount={studioCostsPaid} />
        <Line label="合計">
          <strong>
            {stillMissesCosts(done) ? `約 ${wanText(year.earned)}` : <Money amount={year.earned} />}
          </strong>
        </Line>
      </Section>
      <Section title="手上的，今年會做完的">
        <CaseRows cases={inHand} today={today} />
        {inHand.length === 0 && <li className="group__item muted">沒有簽了約、今年會做完的案子。</li>}
        {designFees.asked > 0 && (
          <Line label="已請款、還沒收的設計費">
            <Money amount={designFees.asked} />
          </Line>
        )}
        <CostsLine label="工作室開銷，年底前" amount={studioCostsAhead} />
        <Line label="到年底">
          <strong>
            {isAtMost(year) ? '最多' : '約'} {wanText(year.byYearEnd)}
          </strong>
        </Line>
      </Section>
      {nextYear.length > 0 && (
        <Section title="明年才做完，算明年的" note={`${nextYear.length} 案大概 ${wanText(nextTotal)}，還沒扣明年的工作室開銷。`}>
          <CaseRows cases={nextYear} today={today} />
        </Section>
      )}
      <UsualCase year={year} />
    </>
  )
}

export default YearLedger
