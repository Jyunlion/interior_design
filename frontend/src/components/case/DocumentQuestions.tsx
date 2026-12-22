import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ClientRequest } from '../../api/types.ts'
import { type DocumentKind, questionTitle } from '../../lib/clientRequests.ts'
import ErrorText from '../ErrorText.tsx'
import { RequestItem } from './CaseClientRequests.tsx'

type Props = {
  caseId: number
  clientName?: string
  kind: DocumentKind
  documentId?: number
  versions?: { id: number; version: number }[]
  onChanged?: () => void
}

function DocumentQuestions({ caseId, clientName = '', kind, documentId, versions = [], onChanged }: Props) {
  const [questions, setQuestions] = useState<ClientRequest[]>([])
  const [shownIds, setShownIds] = useState<number[]>([])
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listClientRequests(caseId)
      .then((listed) => {
        const asked = (Array.isArray(listed) ? listed : []).filter((request) => request.sourceKind === kind && (!documentId || request.sourceId === documentId))
        const waiting = asked.filter((request) => request.status === 'received').map((request) => request.id)
        setQuestions(asked)
        setShownIds((shown) => [...new Set([...shown, ...waiting])])
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, kind, documentId])

  useEffect(load, [load])

  const shown = questions.filter((question) => shownIds.includes(question.id))
  if (shown.length === 0) {
    return <ErrorText message={error} />
  }
  const waiting = shown.filter((question) => question.status === 'received').length
  return (
    <section className="stack" aria-label="業主簽名前的提問">
      <h2>
        業主簽名前的提問<span className="muted">{waiting > 0 ? `（${waiting} 則待回覆）` : '（已回覆）'}</span>
      </h2>
      <ErrorText message={error} />
      <ul className="group">
        {shown.map((question) => (
          <RequestItem
            key={question.id}
            request={question}
            title={questionTitle(question, versions)}
            context={{ caseId, clientName, orders: [] }}
            onChanged={() => {
              load()
              onChanged?.()
            }}
          />
        ))}
      </ul>
    </section>
  )
}

export default DocumentQuestions
