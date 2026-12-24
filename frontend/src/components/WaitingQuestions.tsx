import { revealHeading } from '../lib/reveal.ts'

function WaitingQuestions({ count }: { count: number }) {
  if (count === 0) {
    return null
  }

  function goAnswer() {
    const questions = document.querySelector<HTMLElement>('#document-questions')
    questions?.setAttribute('tabindex', '-1')
    revealHeading(questions)
  }

  return (
    <div className="notice notice--warning notice--action">
      <span>業主有 {count} 個提問還沒回覆</span>
      <button type="button" className="button button--secondary button--small" onClick={goAnswer}>
        去回覆
      </button>
    </div>
  )
}

export default WaitingQuestions
