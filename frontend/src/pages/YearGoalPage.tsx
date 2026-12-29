import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { YearGoal } from '../api/types.ts'
import { yearGoalApi } from '../api/yearGoal.ts'
import AppNav from '../components/AppNav.tsx'
import HelpFold from '../components/HelpFold.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import GoalForm from '../components/year/GoalForm.tsx'
import YearLedger, { UnsureCases } from '../components/year/YearLedger.tsx'
import YearPicture from '../components/year/YearPicture.tsx'
import { useWhenRecorded } from '../lib/recorded.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { wanText, yearStory } from '../lib/yearGoal.ts'
import { tryNextCasePath } from '../lib/nextCase.ts'
import '../styles/year-goal.css'

function Goal({ year, onSaved }: { year: YearGoal; onSaved: (year: YearGoal) => void }) {
  const [editing, setEditing] = useState(false)
  if (editing || year.goal === 0) {
    return (
      <GoalForm
        year={year}
        onSaved={(saved) => {
          onSaved(saved)
          setEditing(false)
        }}
        onCancel={year.goal > 0 ? () => setEditing(false) : undefined}
      />
    )
  }
  return (
    <div className="year-goal-set">
      <span>
        <span className="muted">今年想留下</span>
        <strong>
          <Money amount={year.goal} />
        </strong>
      </span>
      <button type="button" className="button button--secondary button--small" onClick={() => setEditing(true)}>
        改目標
      </button>
    </div>
  )
}

function Answer({ year }: { year: YearGoal }) {
  const { clauses, notes } = yearStory(year)
  return (
    <header className="year-story">
      <h2>
        {clauses.map((clause, index) => (
          <span key={clause}>
            {clause}
            {index < clauses.length - 1 ? '，' : '。'}
          </span>
        ))}
      </h2>
      {year.goal > 0 && <YearPicture year={year} />}
      {notes.map((note) => (
        <p key={note} className="muted">
          {note}
        </p>
      ))}
    </header>
  )
}

function YearGoalPage() {
  const { state } = useLocation()
  const { value: year, phase, error, reload, set } = useLoaded('year-goal', yearGoalApi.get)
  useWhenRecorded(null, reload)
  return (
    <main className="page page--with-bar page--wide desk year-goal">
      <PageHeader title="今年賺到哪了" backTo={state?.back ?? '/money'} />
      {phase === 'loading' && <p className="muted">載入中…</p>}
      {phase === 'failed' && <LoadRetryNotice text={`今年的數字沒載入：${error}`} onRetry={reload} />}
      {year && (
        <>
          <div className="desk__side year-goal__side">
            {year.goal > 0 && <Answer year={year} />}
            <Goal key={year.goal} year={year} onSaved={set} />
            {year.goal === 0 && <Answer year={year} />}
            <Link className="button button--secondary button--block" to={tryNextCasePath()}>
              再接一案看看
            </Link>
          </div>
          <div className="desk__main year-goal__main">
            <UnsureCases year={year} />
            <YearLedger year={year} />
            <HelpFold topic="怎麼算的">
              案子算在驗收的那一年：今年驗收的，不管哪年開工，整案毛利都算今年；手上的案子看預計完工日或最後一次進場，超過年底的整案算明年。已驗收的用實際毛利，還沒記的支出先照報價成本扣，和月報、結案檢討一樣；手上的用預估毛利，和支出分頁一樣，都是未稅。設計費算在收到的那天，工作室開銷算在付款日。還沒簽的報價
              {year.designFees.unasked > 0 && `、還沒請款的設計費（${wanText(year.designFees.unasked)}）`}
              都不算。年度總表看的是現金收付，所以數字會不一樣。目標每年沿用，隨時可以改。
            </HelpFold>
          </div>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default YearGoalPage
