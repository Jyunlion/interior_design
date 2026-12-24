import { revealHeading } from '../lib/reveal.ts'
import NoticeRow from './sheet/NoticeRow.tsx'

function WaitingQuestions({ count }: { count: number }) {
  if (count === 0) {
    return null
  }

  function goAnswer() {
    const questions = document.querySelector<HTMLElement>('#document-questions')
    questions?.setAttribute('tabindex', '-1')
    revealHeading(questions)
  }

  return <NoticeRow title={`業主有 ${count} 個提問還沒回覆`} does="去回覆" onSelect={goAnswer} />
}

export default WaitingQuestions
