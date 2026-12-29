import { type PathStage, type PathStep, stepPanelId } from '../../lib/acceptancePath.ts'
import '../../styles/handover-steps.css'
import '../../styles/acceptance-steps.css'

type Props = { path: PathStage[]; now: PathStep | undefined; shown: PathStep | undefined; onShow: (step: PathStep) => void }

function AcceptanceSteps({ path, now, shown, onShow }: Props) {
  return (
    <ol className="handover-steps acceptance-steps" aria-label="驗收三步驟">
      {path.map(({ step, title, state, done }, index) => (
        <li key={step} className={`handover-steps__step${done ? ' handover-steps__step--done' : ''}`} aria-current={step === now ? 'step' : undefined}>
          <button type="button" className="acceptance-steps__open" aria-expanded={step === shown} aria-controls={stepPanelId(step)} onClick={() => onShow(step)}>
            <span className="handover-steps__mark" aria-hidden="true">
              {done ? '✓' : index + 1}
            </span>
            <span>{title}</span>
            {done && <span className="visually-hidden">（完成）</span>}
            <small className="acceptance-steps__state">{state}</small>
          </button>
        </li>
      ))}
    </ol>
  )
}

export default AcceptanceSteps
