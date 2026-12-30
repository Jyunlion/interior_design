import type { ShareQuestions } from '../../api/types.ts'
import type { QuestionWords } from '../../lib/questionWords.ts'
import ClientRequestSection from './ClientRequestSection.tsx'
import TellDesigner from './TellDesigner.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { questions?: ShareQuestions; words: QuestionWords; open: boolean; about: string }

function AskOrTell({ token, questions, words, open, about, onUpdated }: Props) {
  return (
    <>
      {questions && <ClientRequestSection token={token} requests={questions.items} changeOrders={[]} canRequest={questions.canAsk} question={words} onUpdated={onUpdated} />}
      {open && !questions?.canAsk && <TellDesigner about={about} />}
    </>
  )
}

export default AskOrTell
