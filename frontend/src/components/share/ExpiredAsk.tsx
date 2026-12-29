import { useState, type ReactNode } from 'react'
import type { ShareQuestions, ShareView } from '../../api/types.ts'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import { beforeSigning, renewalQuestion } from '../../lib/questionWords.ts'
import ClientRequestSection from './ClientRequestSection.tsx'

type Props = { token: string; name: string; until: string; questions?: ShareQuestions; onUpdated: (view: ShareView) => void }

function ExpiredAsk({ token, name, until, questions, onUpdated }: Props) {
  const visit = useProgressVisit()
  const [renewing, setRenewing] = useState(false)
  const question = renewalQuestion(name)
  const asked = questions?.items.some(({ description, status }) => description === question && status === 'received')
  let answer: ReactNode = null
  if (asked) {
    answer = <strong>已請設計師更新，更新好會再傳給您</strong>
  } else if (questions?.canAsk && !renewing) {
    answer = (
      <button type="button" className="button button--primary no-print" onClick={() => setRenewing(true)}>
        請設計師更新{name}
      </button>
    )
  }
  return (
    <>
      <div className="notice notice--warning stack">
        <span>
          {name}有效至 {until}，已經過期，更新後才能簽
        </span>
        {answer}
      </div>
      {questions && (
        <ClientRequestSection
          key={renewing ? 'renewing' : 'asking'}
          token={token}
          requests={questions.items}
          changeOrders={[]}
          canRequest={questions.canAsk && (renewing || visit.asking)}
          question={beforeSigning}
          startWith={renewing ? question : ''}
          onUpdated={(view) => {
            setRenewing(false)
            onUpdated(view)
          }}
        />
      )}
    </>
  )
}

export default ExpiredAsk
