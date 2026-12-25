import { Link } from 'react-router'
import type { Case, Studio } from '../api/types.ts'
import SampleCaseButton from './SampleCaseButton.tsx'
import { firstDaySteps, type FirstDayStep } from '../lib/firstDay.ts'

function StepRow({ step, number }: { step: FirstDayStep; number: number }) {
  const body = (
    <>
      <span className="first-day__number" aria-hidden="true">
        {step.done ? '✓' : number}
      </span>
      <span className="group__main">
        <span className="group__title">{step.label}</span>
        <span className="muted">{step.hint}</span>
      </span>
      <span className={step.done ? 'badge badge--confirmed' : 'badge'}>{step.done ? '已完成' : '還沒做'}</span>
    </>
  )
  return (
    <li className={step.done ? 'first-day__step first-day__step--done' : 'first-day__step'}>
      {step.to ? (
        <Link className="group__link" to={step.to}>
          {body}
        </Link>
      ) : (
        <span className="group__link">{body}</span>
      )}
    </li>
  )
}

function FirstDayGuide({ studio, cases, sampleListed }: { studio: Studio | null; cases: Case[]; sampleListed: boolean }) {
  const steps = firstDaySteps(studio, cases)
  return (
    <section className="first-day stack" aria-labelledby="first-day-title">
      <h2 id="first-day-title" className="first-day__title">
        {cases.length === 0 ? '歡迎！第一天先做這三件事' : '再一步就能傳報價給業主'}
      </h2>
      {cases.length === 0 && (
        <Link className="button button--primary button--large button--block" to="/cases/new">
          新增第一個案件
        </Link>
      )}
      {cases.length === 0 && <SampleCaseButton />}
      <ol className="group first-day__steps" aria-label="第一天三步驟">
        {steps.map((step, index) => (
          <StepRow key={step.label} step={step} number={index + 1} />
        ))}
      </ol>
      {cases.length > 0 && !sampleListed && <SampleCaseButton />}
      {cases.length === 0 && (
        <Link className="button button--quiet" to="/intakes">
          還沒見過客戶？從新客需求調查開始
        </Link>
      )}
    </section>
  )
}

export default FirstDayGuide
