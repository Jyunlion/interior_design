import { type MeetingQuestion, questionId } from '../lib/firstMeeting.ts'
import { scrollBehavior } from '../lib/reveal.ts'
import '../styles/question-tape.css'

type Props = { questions: MeetingQuestion[]; settled: (question: MeetingQuestion) => boolean }

function QuestionTape({ questions, settled }: Props) {
  const next = questions.find((question) => !settled(question))
  const asked = questions.filter(settled).length

  return (
    <div className="question-tape">
      <div className="question-tape__track" role="img" aria-label={`${questions.length} 題問了 ${asked} 題`}>
        {questions.map((question) => (
          <span key={question.key} className={`question-tape__part${settled(question) ? ' question-tape__part--asked' : question === next ? ' question-tape__part--next' : ''}`} />
        ))}
      </div>
      <div className="question-tape__now">
        {next ? (
          <button type="button" onClick={() => document.getElementById(questionId(next.key))?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' })}>
            <span className="question-tape__ask">問到：{next.ask}</span>
          </button>
        ) : (
          <strong>都問完了</strong>
        )}
        <span aria-hidden="true">
          {asked}／{questions.length} 題
        </span>
      </div>
    </div>
  )
}

export default QuestionTape
